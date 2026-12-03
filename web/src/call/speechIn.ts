/**
 * SpeechRecognition wrapper + text-input fallback.
 *
 * Usage:
 *   const sr = createSpeechIn();
 *   sr.onResult((text) => { ... });
 *   sr.onError((err) => { ... });
 *   sr.onSilence(8, () => { ... });
 *   sr.start();
 *   sr.stop();
 */

type ResultCb = (text: string) => void;
type ErrorCb = (error: string) => void;
type SilenceCb = () => void;

// Detect availability once at module load.
// Safari on iOS ≥ 14.5 exposes webkitSpeechRecognition but not SpeechRecognition.
// We also confirm the constructor is actually callable (some iOS Safari versions expose
// the name but throw on construction).
export const speechAvailable: boolean = (() => {
  if (typeof window === "undefined") return false;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ctor = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
  if (!ctor) return false;
  try {
    // A quick sanity-check: attempt construction but immediately abort.
    const test = new ctor() as SpeechRecognition;
    test.abort?.();
    return true;
  } catch {
    return false;
  }
})();

export interface SpeechIn {
  start(): void;
  stop(): void;
  onResult(cb: ResultCb): void;
  onError(cb: ErrorCb): void;
  /** Fire cb if no speech is detected within `seconds` of the last result (or start). */
  onSilence(seconds: number, cb: SilenceCb): void;
  /** Remove any fallback textarea from the DOM. */
  destroy(): void;
}

export function createSpeechIn(container?: HTMLElement): SpeechIn {
  if (speechAvailable) {
    return createNativeSpeechIn();
  }
  return createTextFallback(container ?? document.body);
}

// ---------------------------------------------------------------------------
// Native SpeechRecognition
// ---------------------------------------------------------------------------

function createNativeSpeechIn(): SpeechIn {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const SR = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
  const recognition: SpeechRecognition = new SR();
  recognition.continuous = false;
  recognition.interimResults = false;
  recognition.lang = "en-US";

  let resultCb: ResultCb | null = null;
  let errorCb: ErrorCb | null = null;
  let silenceCb: SilenceCb | null = null;
  let silenceSeconds = 8;
  let silenceTimer: ReturnType<typeof setTimeout> | null = null;
  let active = false;

  function resetSilenceTimer() {
    if (silenceTimer !== null) clearTimeout(silenceTimer);
    if (silenceCb && active) {
      silenceTimer = setTimeout(() => {
        silenceCb!();
      }, silenceSeconds * 1000);
    }
  }

  recognition.onresult = (event: SpeechRecognitionEvent) => {
    const text = event.results[event.results.length - 1][0].transcript.trim();
    if (text && resultCb) {
      resultCb(text);
    }
    resetSilenceTimer();
    // Restart recognition to keep listening.
    if (active) {
      try { recognition.start(); } catch { /* already started */ }
    }
  };

  recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
    if (event.error === "no-speech") {
      // Handled by silence timer.
      return;
    }
    errorCb?.(event.error);
  };

  recognition.onend = () => {
    // Restart only if still active (not explicitly stopped).
    if (active) {
      try { recognition.start(); } catch { /* ignore */ }
    }
  };

  return {
    start() {
      active = true;
      recognition.start();
      resetSilenceTimer();
    },
    stop() {
      active = false;
      if (silenceTimer !== null) clearTimeout(silenceTimer);
      recognition.stop();
    },
    onResult(cb) { resultCb = cb; },
    onError(cb) { errorCb = cb; },
    onSilence(seconds, cb) {
      silenceSeconds = seconds;
      silenceCb = cb;
    },
    destroy() { /* nothing to clean up */ },
  };
}

// ---------------------------------------------------------------------------
// Text-input fallback (used when SpeechRecognition is unavailable)
// ---------------------------------------------------------------------------

function createTextFallback(container: HTMLElement): SpeechIn {
  let resultCb: ResultCb | null = null;
  let errorCb: ErrorCb | null = null;
  let silenceCb: SilenceCb | null = null;
  let silenceSeconds = 8;
  let silenceTimer: ReturnType<typeof setTimeout> | null = null;
  let active = false;

  // Build the fallback UI.
  const wrapper = document.createElement("div");
  wrapper.className = "speech-fallback";
  wrapper.setAttribute("role", "group");
  wrapper.setAttribute("aria-label", "Type your message to Bella");

  const textarea = document.createElement("textarea");
  textarea.rows = 2;
  textarea.placeholder = "Type what you'd say…";
  textarea.setAttribute("aria-label", "Caller text input");

  const button = document.createElement("button");
  button.textContent = "Send";
  button.setAttribute("aria-label", "Send message to Bella");
  button.type = "button";

  wrapper.appendChild(textarea);
  wrapper.appendChild(button);
  wrapper.style.display = "none"; // shown only while Bella is listening
  container.appendChild(wrapper);

  function resetSilenceTimer() {
    if (silenceTimer !== null) clearTimeout(silenceTimer);
    if (silenceCb && active) {
      silenceTimer = setTimeout(() => {
        silenceCb!();
      }, silenceSeconds * 1000);
    }
  }

  function submit() {
    const text = textarea.value.trim();
    if (!text) return;
    textarea.value = "";
    resultCb?.(text);
    resetSilenceTimer();
  }

  button.addEventListener("click", submit);
  textarea.addEventListener("keydown", (e: KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  });

  return {
    start() {
      active = true;
      wrapper.style.display = "";
      textarea.focus();
      resetSilenceTimer();
    },
    stop() {
      active = false;
      if (silenceTimer !== null) clearTimeout(silenceTimer);
      wrapper.style.display = "none";
    },
    onResult(cb) { resultCb = cb; },
    onError(cb) { errorCb = cb; },
    onSilence(seconds, cb) {
      silenceSeconds = seconds;
      silenceCb = cb;
    },
    destroy() {
      wrapper.remove();
    },
  };
}
