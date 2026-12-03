/**
 * Call controller — wires the state machine, speech APIs, silence timers,
 * and the Worker API together.
 *
 * All side effects (speech, fetch, timers) live here.
 * The pure transition() function in stateMachine.ts has no side effects.
 *
 * Usage:
 *   const ctrl = createCallController({ onStateChange, onCaption, workerUrl });
 *   ctrl.start();   // user pressed the call button
 *   ctrl.hangUp();  // user pressed hang-up
 */

import { transition } from "./stateMachine";
import { createSpeechIn } from "./speechIn";
import { createSpeechOut } from "./speechOut";
import { postTurn } from "./apiClient";
import { buildMessageRecord } from "../owner/messageExtractor";
import type { CaptionBar } from "./captionBar";
import type {
  CallState,
  CallEvent,
  TurnRequest,
  TurnResponse,
  ConversationTurn,
  ShopConfig,
} from "../../../shared/types";

/** Signature matching both postTurn() and mockPostTurn(). */
export type PostTurnFn = (req: TurnRequest, workerUrl?: string) => Promise<TurnResponse>;

// ---------------------------------------------------------------------------
// Public interface
// ---------------------------------------------------------------------------

export interface CallControllerOptions {
  /** Called whenever the state changes. */
  onStateChange?: (state: CallState) => void;
  /** Caption bar for displaying Bella/caller text. */
  captionBar?: CaptionBar;
  /** Container element for the text-input fallback. */
  speechContainer?: HTMLElement;
  /** Base URL of the Cloudflare Worker. Defaults to /api/turn. */
  workerUrl?: string;
  /** Loads shop config on demand; called at the start of each call. */
  getShopConfig?: () => ShopConfig;
  /**
   * Override the postTurn function. When provided (e.g. with mockPostTurn),
   * the workerUrl is ignored and no network call is made.
   */
  postTurnFn?: PostTurnFn;
}

export interface CallController {
  /** Start a call. No-op if not in idle state. */
  start(): void;
  /** Hang up from any active state. */
  hangUp(): void;
  /** Call again after ended state. */
  callAgain(): void;
  /** Current state. */
  readonly state: CallState;
}

// ---------------------------------------------------------------------------
// Defaults
// ---------------------------------------------------------------------------

const DEFAULT_SHOP_CONFIG: ShopConfig = {
  name: "the shop",
  hours: "during business hours",
  services: [],
  greeting: "Thank you for calling!",
};

const SILENCE_TIMEOUT_SECONDS = 8;
const HARD_TIMEOUT_MS = 95_000;

/** Canned fallback text for TURN_ERROR. */
const SAY_AGAIN_TEXT = "I'm sorry, could you say that again?";

/** Canned text for first silence timeout. */
const SILENCE_PROMPT_TEXT = "Are you still there? Go ahead whenever you're ready.";

/** Canned text for second silence timeout / hard timeout. */
const FAREWELL_TIMEOUT_TEXT =
  "I haven't heard anything for a bit. The owner will be in touch. Have a great day!";

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

export function createCallController(options: CallControllerOptions = {}): CallController {
  const {
    onStateChange,
    captionBar,
    speechContainer,
    workerUrl = "/api/turn",
    getShopConfig,
    postTurnFn,
  } = options;

  // Use the injected postTurnFn if provided, otherwise use the real API client.
  const callPostTurn = postTurnFn ?? postTurn;

  let currentState: CallState = "idle";
  let shopConfig: ShopConfig = DEFAULT_SHOP_CONFIG;
  let history: ConversationTurn[] = [];
  let silenceAttempt = 0;
  let silenceTimer: ReturnType<typeof setTimeout> | null = null;
  let hardTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
  let lastBellaSpeech = ""; // tracks the last Bella text for TURN_ERROR replay

  // -------------------------------------------------------------------------
  // Speech wrappers (created once; re-used across calls)
  // -------------------------------------------------------------------------
  const speechOut = createSpeechOut();
  const speechIn = createSpeechIn(speechContainer);

  speechIn.onResult((text) => {
    if (currentState !== "listening" && currentState !== "confirming") return;
    captionBar?.show("caller", text);
    dispatch({ type: "SPEECH_RESULT", text });
  });

  speechIn.onError((err) => {
    console.warn("[Bella] SpeechRecognition error:", err);
    // Minor errors (like no-speech) are handled by silence timer; ignore others gracefully.
  });

  speechIn.onSilence(SILENCE_TIMEOUT_SECONDS, () => {
    if (currentState !== "listening" && currentState !== "confirming") return;
    silenceAttempt += 1;
    dispatch({ type: "SILENCE_TIMEOUT", attempt: silenceAttempt <= 1 ? 1 : 2 });
  });

  // -------------------------------------------------------------------------
  // State dispatch
  // -------------------------------------------------------------------------
  function dispatch(event: CallEvent): void {
    let next: CallState;
    try {
      next = transition(currentState, event);
    } catch {
      // Illegal transition — ignore (defensive; shouldn't happen in practice).
      console.warn("[Bella] Ignored illegal event", event.type, "in state", currentState);
      return;
    }
    setState(next, event);
  }

  function setState(next: CallState, triggeringEvent: CallEvent): void {
    currentState = next;
    onStateChange?.(next);
    handleStateEntry(next, triggeringEvent);
  }

  // -------------------------------------------------------------------------
  // State entry effects
  // -------------------------------------------------------------------------
  async function handleStateEntry(state: CallState, event: CallEvent): Promise<void> {
    switch (state) {
      case "idle":
        captionBar?.hide();
        stopTimers();
        break;

      case "ringing":
        // Ring tone would play here via audio; for the demo we just wait ~2 s.
        await sleep(2000);
        dispatch({ type: "RING_DONE" });
        break;

      case "greeting": {
        const greeting = shopConfig.greeting || "Thank you for calling!";
        const bellaText = `${greeting} I'm Bella, the AI receptionist for ${shopConfig.name}. How can I help you today?`;
        // Record the greeting so the LLM knows it has already greeted the caller.
        history.push({ role: "bella", text: bellaText });
        await bellaSpeak(bellaText);
        dispatch({ type: "SPEECH_END" });
        break;
      }

      case "listening":
        silenceAttempt = 0;
        startSilenceTimer();
        speechIn.start();
        break;

      case "thinking":
        clearSilenceTimer();
        speechIn.stop();
        // Extract the latest caller utterance from the event.
        if (event.type === "SPEECH_RESULT") {
          history.push({ role: "caller", text: event.text });
          await callWorker();
        }
        break;

      case "speaking": {
        // When triggered by TURN_OK, speech was already played in callWorker()
        // before the dispatch — do not double-speak.
        let textToSpeak: string | null = null;
        let nextState: "listening" | "ended" = "listening";

        if (event.type === "TURN_ERROR") {
          textToSpeak = SAY_AGAIN_TEXT;
        } else if (event.type === "SILENCE_TIMEOUT") {
          if (event.attempt === 1) {
            textToSpeak = SILENCE_PROMPT_TEXT;
          } else {
            textToSpeak = FAREWELL_TIMEOUT_TEXT;
            nextState = "ended";
          }
        }
        // TURN_OK: speech was already played in callWorker(); just advance.

        if (textToSpeak !== null) {
          await bellaSpeak(textToSpeak);
        }
        dispatch({ type: "SPEECH_END", next: nextState });
        break;
      }

      case "confirming":
        // The TurnResponse with intent=confirming_number was already spoken in callWorker().
        // Now listen for the caller's yes/no.
        startSilenceTimer();
        speechIn.start();
        break;

      case "ended":
        stopTimers();
        speechIn.stop();
        saveMessage();
        captionBar?.hide();
        break;
    }
  }

  // -------------------------------------------------------------------------
  // Worker call
  // -------------------------------------------------------------------------
  async function callWorker(): Promise<void> {
    // Build request (history already has the caller's latest turn appended).
    const latestCallerTurn = history[history.length - 1];
    const historyWithoutLast = history.slice(0, -1);

    const req: TurnRequest = {
      shopConfig,
      history: historyWithoutLast,
      callerUtterance: latestCallerTurn?.text ?? "",
    };

    let response: TurnResponse;
    try {
      response = await callPostTurn(req, workerUrl);
    } catch {
      dispatch({ type: "TURN_ERROR" });
      return;
    }

    // Add Bella's reply to history.
    history.push({ role: "bella", text: response.bellaText });
    lastBellaSpeech = response.bellaText;

    // Update running extract with any new fields from this turn.
    if (response.extract) {
      Object.assign(lastExtract, response.extract);
    }

    // Speak immediately here (before dispatching state change) so the
    // caption and speech start before we're in the new state.
    captionBar?.show("bella", response.bellaText);
    await bellaSpeak(response.bellaText);

    dispatch({ type: "TURN_OK", response });
  }

  // -------------------------------------------------------------------------
  // Speech helpers
  // -------------------------------------------------------------------------
  async function bellaSpeak(text: string): Promise<void> {
    captionBar?.show("bella", text);
    try {
      await speechOut.speak(text, shopConfig.voiceName);
    } catch {
      // TTS failure is non-fatal; caption is already shown.
    }
  }

  // -------------------------------------------------------------------------
  // Timers
  // -------------------------------------------------------------------------
  function startSilenceTimer(): void {
    clearSilenceTimer();
    silenceTimer = setTimeout(() => {
      if (currentState === "listening" || currentState === "confirming") {
        silenceAttempt += 1;
        dispatch({ type: "SILENCE_TIMEOUT", attempt: silenceAttempt <= 1 ? 1 : 2 });
      }
    }, SILENCE_TIMEOUT_SECONDS * 1000);
  }

  function clearSilenceTimer(): void {
    if (silenceTimer !== null) {
      clearTimeout(silenceTimer);
      silenceTimer = null;
    }
  }

  function startHardTimeout(): void {
    clearHardTimeout();
    hardTimeoutTimer = setTimeout(() => {
      if (currentState !== "idle" && currentState !== "ended") {
        console.warn("[Bella] Hard timeout fired — ending call");
        // Force to ended directly (not via transition to avoid illegal state errors).
        currentState = "ended";
        onStateChange?.(currentState);
        stopTimers();
        speechIn.stop();
        saveMessage();
        captionBar?.hide();
      }
    }, HARD_TIMEOUT_MS);
  }

  function clearHardTimeout(): void {
    if (hardTimeoutTimer !== null) {
      clearTimeout(hardTimeoutTimer);
      hardTimeoutTimer = null;
    }
  }

  function stopTimers(): void {
    clearSilenceTimer();
    clearHardTimeout();
  }

  // -------------------------------------------------------------------------
  // Message persistence
  // -------------------------------------------------------------------------
  function saveMessage(): void {
    // Don't save if no conversation actually happened.
    if (!history.some((t) => t.role === "caller")) return; // nothing said yet

    const record = buildMessageRecord(lastExtract, [...history]);

    try {
      const existing = JSON.parse(localStorage.getItem("bella.messages") ?? "[]");
      existing.unshift(record); // newest first
      localStorage.setItem("bella.messages", JSON.stringify(existing));
    } catch (e) {
      if (e instanceof DOMException && e.name === "QuotaExceededError") {
        alert("Storage full — please delete some old messages from the owner view.");
      }
    }
  }

  // Track the latest extract across turns so saveMessage() can use it.
  const lastExtract: Partial<{
    callerName: string;
    phone: string;
    reason: string;
    urgency: "low" | "normal" | "urgent";
    suggestedReply: string;
  }> = {};

  // -------------------------------------------------------------------------
  // Public controller
  // -------------------------------------------------------------------------
  const controller: CallController = {
    get state() {
      return currentState;
    },

    start() {
      if (currentState !== "idle") return;

      // Load shop config fresh on each call.
      shopConfig = getShopConfig?.() ?? loadShopConfig();
      history = [];
      silenceAttempt = 0;
      Object.keys(lastExtract).forEach((k) => delete (lastExtract as Record<string, unknown>)[k]);

      startHardTimeout();
      dispatch({ type: "CALL_PRESSED" });
    },

    hangUp() {
      if (currentState === "idle" || currentState === "ended") return;
      speechIn.stop();
      stopTimers();
      dispatch({ type: "HANG_UP" });
    },

    callAgain() {
      if (currentState !== "ended") return;
      dispatch({ type: "CALL_AGAIN" });
    },
  };

  return controller;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function loadShopConfig(): ShopConfig {
  try {
    const raw = localStorage.getItem("bella.shop");
    if (raw) {
      const parsed = JSON.parse(raw) as ShopConfig;
      if (parsed.name && parsed.hours && Array.isArray(parsed.services)) {
        return parsed;
      }
    }
  } catch {
    /* ignore */
  }
  return {
    name: "the shop",
    hours: "during business hours",
    services: [],
    greeting: "Thank you for calling!",
  };
}
