import { transition } from "../../../web/src/call/stateMachine";
import { buildMessageRecord, type PartialExtract } from "../../../web/src/owner/messageExtractor";
import { buildSpokenGreeting } from "../../../shared/greeting";
import type {
  CallEvent,
  CallState,
  ConversationTurn,
  MessageRecord,
  ShopConfig,
} from "../../../shared/types";
import type { LLMProvider } from "../providers/interface";
import { executeTurn } from "../turn";
import { spokenForTurn } from "./readBack";
import { tokenizeForRelay } from "./tokens";

export type RelayOutbound =
  | { type: "text"; token: string; last: boolean; interruptible: true }
  | { type: "end"; handoffData: string };

const SAY_AGAIN = "I'm sorry, could you say that again?";

export interface RelaySnapshot {
  state: CallState;
  history: ConversationTurn[];
  extract: PartialExtract;
  callSid: string;
  from: string;
  to: string;
  message: MessageRecord | null;
}

export interface RelaySessionOptions {
  provider: LLMProvider;
  shop: ShopConfig;
  send: (message: RelayOutbound) => void;
  /** Test hook. Runs before each text token so an interrupt can land mid-stream. */
  beforeToken?: (index: number, token: string) => void | Promise<void>;
  snapshot?: RelaySnapshot;
  onMessage?: (record: MessageRecord) => void;
}

/**
 * One phone call. Drives the existing 8-state machine and executeTurn.
 * In-flight generation is cancelled by aborting the AbortSignal passed to
 * the provider. Interrupt handling does not wait on that call, so a second
 * WebSocket message can abort it while fetch() is in flight.
 */
export class RelaySession {
  readonly errors: string[] = [];
  private readonly provider: LLMProvider;
  private readonly shop: ShopConfig;
  private sendMessage: (message: RelayOutbound) => void;
  private readonly beforeToken?: RelaySessionOptions["beforeToken"];
  private readonly onMessage?: (record: MessageRecord) => void;

  private state: CallState;
  private history: ConversationTurn[];
  private extract: PartialExtract;
  private callSid: string;
  private from: string;
  private to: string;
  private message: MessageRecord | null;

  private controller: AbortController | null = null;
  private streaming = false;
  private callerCommitted = false;
  private pendingUtterance: string | null = null;
  private queue: Promise<void> = Promise.resolve();

  constructor(options: RelaySessionOptions) {
    this.provider = options.provider;
    this.shop = options.shop;
    this.sendMessage = options.send;
    this.beforeToken = options.beforeToken;
    this.onMessage = options.onMessage;
    const saved = options.snapshot;
    this.state = saved?.state ?? "idle";
    this.history = saved?.history ? saved.history.map((turn) => ({ ...turn })) : [];
    this.extract = saved?.extract ? { ...saved.extract } : {};
    this.callSid = saved?.callSid ?? "";
    this.from = saved?.from ?? "";
    this.to = saved?.to ?? "";
    this.message = saved?.message ?? null;
  }

  bindSend(send: (message: RelayOutbound) => void): void {
    this.sendMessage = send;
  }

  get callState(): CallState {
    return this.state;
  }

  get savedMessage(): MessageRecord | null {
    return this.message;
  }

  snapshot(): RelaySnapshot {
    return {
      state: this.state,
      history: this.history.map((turn) => ({ ...turn })),
      extract: { ...this.extract },
      callSid: this.callSid,
      from: this.from,
      to: this.to,
      message: this.message,
    };
  }

  /**
   * Apply one Conversation Relay message.
   * Interrupt aborts immediately and does not wait behind the in-flight turn.
   */
  handleMessage(raw: string): Promise<void> {
    const type = peekType(raw);
    if (type === "interrupt") {
      this.controller?.abort();
      this.applyInterrupt(peekHeard(raw));
      return Promise.resolve();
    }
    const run = this.queue.then(() => this.dispatch(raw));
    this.queue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  close(): void {
    this.controller?.abort();
    if (this.state !== "idle" && this.state !== "ended") {
      try {
        this.step({ type: "HANG_UP" });
      } catch {
        this.state = "ended";
      }
    }
    this.finishCall();
  }

  private async dispatch(raw: string): Promise<void> {
    let message: Record<string, unknown>;
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (typeof parsed !== "object" || parsed === null) return;
      message = parsed as Record<string, unknown>;
    } catch {
      return;
    }
    const type = typeof message.type === "string" ? message.type : "";
    switch (type) {
      case "setup":
        this.onSetup(message);
        return;
      case "prompt":
        if (message.last === false) return;
        await this.beginUtterance(typeof message.voicePrompt === "string" ? message.voicePrompt : "");
        return;
      case "dtmf":
        await this.onDtmf(message);
        return;
      case "error":
        this.onError(message);
        return;
      default:
        return;
    }
  }

  private onSetup(message: Record<string, unknown>): void {
    if (this.state !== "idle") return;
    this.callSid = stringField(message.callSid);
    this.from = stringField(message.from);
    this.to = stringField(message.to);
    this.step({ type: "CALL_PRESSED" });
    this.step({ type: "RING_DONE" });
    this.history.push({ role: "bella", text: buildSpokenGreeting(this.shop) });
    this.step({ type: "SPEECH_END" });
  }

  private async onDtmf(message: Record<string, unknown>): Promise<void> {
    const digit = stringField(message.digit);
    if (!/^[0-9*#]$/.test(digit)) return;
    await this.beginUtterance(`The caller pressed ${digit}.`);
  }

  private onError(message: Record<string, unknown>): void {
    const description = stringField(message.description) || "unknown";
    this.errors.push(description);
    if (this.state !== "listening" || this.controller) return;
    this.sendMessage({ type: "text", token: SAY_AGAIN, last: true, interruptible: true });
    this.history.push({ role: "bella", text: SAY_AGAIN });
  }

  private async beginUtterance(utterance: string): Promise<void> {
    const text = utterance.trim();
    if (!text) return;
    if (this.state === "confirming") {
      // The browser machine has no confirming → thinking edge. Finish the
      // confirm-wait, then take the answer as a normal turn.
      this.step({ type: "SPEECH_RESULT", text });
      this.step({ type: "SPEECH_END" });
    }
    if (this.state !== "listening") return;

    const controller = new AbortController();
    this.controller = controller;
    this.callerCommitted = false;
    this.pendingUtterance = text;
    this.step({ type: "SPEECH_RESULT", text });
    try {
      await this.completeTurn(text, controller.signal);
    } finally {
      if (this.controller === controller) this.controller = null;
    }
  }

  private async completeTurn(utterance: string, signal: AbortSignal): Promise<void> {
    const result = await executeTurn(
      {
        shopConfig: this.shop,
        history: this.history.slice(),
        callerUtterance: utterance,
      },
      this.provider,
      signal
    );

    if (signal.aborted || (!result.ok && result.error === "cancelled")) {
      this.commitCaller();
      this.bargeToListening();
      return;
    }

    if (!result.ok) {
      this.commitCaller();
      this.history.push({ role: "bella", text: SAY_AGAIN });
      const finished = await this.stream(SAY_AGAIN, signal);
      if (!finished || signal.aborted) {
        this.bargeToListening();
        return;
      }
      this.step({ type: "TURN_ERROR" });
      this.step({ type: "SPEECH_END" });
      return;
    }

    this.commitCaller();
    if (result.response.extract) Object.assign(this.extract, result.response.extract);
    const spoken = spokenForTurn(result.response);
    this.history.push({ role: "bella", text: spoken });
    const finished = await this.stream(spoken, signal);
    if (!finished || signal.aborted) {
      this.bargeToListening();
      return;
    }

    const next = this.step({ type: "TURN_OK", response: result.response });
    if (next === "speaking") this.step({ type: "SPEECH_END" });
    if (next === "ended") {
      this.finishCall();
      this.sendMessage({
        type: "end",
        handoffData: JSON.stringify({ reason: "message-complete", callSid: this.callSid }),
      });
    }
  }

  private async stream(text: string, signal: AbortSignal): Promise<boolean> {
    const tokens = tokenizeForRelay(text);
    this.streaming = true;
    try {
      for (let i = 0; i < tokens.length; i++) {
        if (signal.aborted) return false;
        await this.beforeToken?.(i, tokens[i]!);
        if (signal.aborted) return false;
        this.sendMessage({
          type: "text",
          token: tokens[i]!,
          last: i === tokens.length - 1,
          interruptible: true,
        });
      }
      return true;
    } finally {
      this.streaming = false;
    }
  }

  private applyInterrupt(heard: string): void {
    if (heard) {
      const last = this.history[this.history.length - 1];
      if (last?.role === "bella") last.text = heard;
    }
    this.streaming = false;
    this.bargeToListening();
  }

  private bargeToListening(): void {
    if (this.state === "thinking" || this.state === "speaking" || this.state === "confirming") {
      this.step({ type: "INTERRUPTED" });
    }
  }

  private commitCaller(): void {
    if (this.callerCommitted || this.pendingUtterance === null) return;
    this.history.push({ role: "caller", text: this.pendingUtterance });
    this.callerCommitted = true;
  }

  private finishCall(): MessageRecord | null {
    if (this.message) return this.message;
    if (!this.history.some((turn) => turn.role === "caller")) return null;
    this.message = buildMessageRecord(this.extract, this.history);
    this.onMessage?.(this.message);
    return this.message;
  }

  private step(event: CallEvent): CallState {
    const next = transition(this.state, event);
    this.state = next;
    return next;
  }
}

export function createRelaySession(options: RelaySessionOptions): RelaySession {
  return new RelaySession(options);
}

function peekType(raw: string): string | null {
  try {
    const parsed = JSON.parse(raw) as { type?: unknown };
    return typeof parsed.type === "string" ? parsed.type : null;
  } catch {
    return null;
  }
}

function peekHeard(raw: string): string {
  try {
    const parsed = JSON.parse(raw) as { utteranceUntilInterrupt?: unknown };
    return typeof parsed.utteranceUntilInterrupt === "string" ? parsed.utteranceUntilInterrupt : "";
  } catch {
    return "";
  }
}

function stringField(value: unknown): string {
  return typeof value === "string" ? value : "";
}
