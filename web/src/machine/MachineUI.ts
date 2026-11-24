/**
 * MachineUI — builds and manages the skeuomorphic answering machine DOM.
 *
 * Responsibilities:
 *  - Render the machine HTML into a container element.
 *  - Expose the call/hangup buttons and the caption container.
 *  - Update the seven-segment message counter.
 *  - Control the red LED blink.
 *  - Control cassette spool animations.
 *  - React to localStorage changes to keep counter + LED in sync.
 */

import {
  startSpoolSpin,
  stopSpoolSpin,
  triggerRewind,
  startLedBlink,
  stopLedBlink,
  type CassetteSpools,
} from "./animations";
import type { MessageRecord } from "../../../shared/types";

export interface MachineUIElements {
  callBtn: HTMLButtonElement;
  hangupBtn: HTMLButtonElement;
  captionContainer: HTMLElement;
  speechContainer: HTMLElement;
}

export interface MachineUICallbacks {
  onCall(): void;
  onHangup(): void;
  onOwnerView(): void;
  onSettings(): void;
}

export interface MachineUI {
  elements: MachineUIElements;
  /** Update counter and LED to reflect current messages. */
  refresh(): void;
  /** Call state helpers. */
  setCallActive(active: boolean): void;
  /** Trigger the cassette rewind animation (returns when done). */
  rewind(): Promise<void>;
  /** Start/stop spool spin. */
  startSpin(): void;
  stopSpin(): void;
}

export function createMachineUI(
  container: HTMLElement,
  callbacks: MachineUICallbacks
): MachineUI {
  container.innerHTML = buildHTML();

  // -------------------------------------------------------------------------
  // Query DOM elements
  // -------------------------------------------------------------------------
  const q = <T extends HTMLElement>(sel: string): T =>
    container.querySelector(sel) as T;

  const ledEl = q<HTMLElement>(".machine__led");
  const counterEl = q<HTMLElement>(".machine__counter");
  const spoolLeft = q<HTMLElement>(".machine__spool--left");
  const spoolRight = q<HTMLElement>(".machine__spool--right");
  const callBtn = q<HTMLButtonElement>("#btn-call");
  const hangupBtn = q<HTMLButtonElement>("#btn-hangup");
  const captionContainer = q<HTMLElement>(".machine__caption-area");
  const speechContainer = q<HTMLElement>(".machine__speech-area");
  const ownerBtn = q<HTMLButtonElement>("#btn-owner");
  const settingsBtn = q<HTMLButtonElement>("#btn-settings");

  const spools: CassetteSpools = { left: spoolLeft, right: spoolRight };

  // -------------------------------------------------------------------------
  // Wire nav buttons
  // -------------------------------------------------------------------------
  ownerBtn.addEventListener("click", callbacks.onOwnerView);
  settingsBtn.addEventListener("click", callbacks.onSettings);

  // -------------------------------------------------------------------------
  // Wire call / hangup
  // -------------------------------------------------------------------------
  callBtn.addEventListener("click", () => {
    if (!callBtn.disabled) callbacks.onCall();
  });
  hangupBtn.addEventListener("click", () => {
    if (!hangupBtn.disabled) callbacks.onHangup();
  });

  // Keyboard: Enter/Space on the buttons works natively for <button>; nothing extra needed.

  // -------------------------------------------------------------------------
  // Storage listener — keep counter and LED fresh
  // -------------------------------------------------------------------------
  window.addEventListener("storage", (e) => {
    if (e.key === "bella.messages") refresh();
  });

  // -------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------
  function getMessages(): MessageRecord[] {
    try {
      const raw = localStorage.getItem("bella.messages");
      if (raw) return JSON.parse(raw) as MessageRecord[];
    } catch { /* ignore */ }
    return [];
  }

  function refresh(): void {
    const messages = getMessages();
    const unhandled = messages.filter((m) => !m.handled).length;

    // Seven-segment counter: show 0–99
    counterEl.textContent = String(Math.min(unhandled, 99));

    if (unhandled > 0) {
      startLedBlink(ledEl);
    } else {
      stopLedBlink(ledEl);
    }
  }

  function setCallActive(active: boolean): void {
    callBtn.disabled = active;
    hangupBtn.disabled = !active;

    if (active) {
      callBtn.setAttribute("aria-label", "Call in progress");
      hangupBtn.removeAttribute("aria-disabled");
    } else {
      callBtn.setAttribute("aria-label", "Call the shop");
      hangupBtn.setAttribute("aria-disabled", "true");
    }
  }

  // Initial render.
  refresh();
  setCallActive(false);

  return {
    elements: { callBtn, hangupBtn, captionContainer, speechContainer },
    refresh,
    setCallActive,
    startSpin() { startSpoolSpin(spools); },
    stopSpin() { stopSpoolSpin(spools); },
    async rewind() { await triggerRewind(spools); },
  };
}

// ---------------------------------------------------------------------------
// HTML template
// ---------------------------------------------------------------------------
function buildHTML(): string {
  return /* html */ `
<div class="machine" role="main" aria-label="Bella answering machine">
  <div class="machine__brand" aria-hidden="true">BELLA · DIGITAL RECEPTIONIST</div>

  <!-- Screen: LED + counter -->
  <div class="machine__screen" aria-label="Message display">
    <div class="machine__led" aria-hidden="true" title="New messages indicator"></div>
    <div class="machine__screen-center">
      <div class="machine__counter" aria-label="Unhandled message count">0</div>
      <div class="machine__counter-label">NEW MSGS</div>
    </div>
    <div class="machine__screen-brand" aria-hidden="true">📼</div>
  </div>

  <!-- Cassette window -->
  <div class="machine__cassette" aria-hidden="true">
    <div class="machine__cassette-label">BELLA·TAPE</div>
    <div class="machine__spool machine__spool--left"></div>
    <div class="machine__tape-bridge"></div>
    <div class="machine__spool machine__spool--right"></div>
  </div>

  <!-- Caption bar -->
  <div class="machine__caption-area"></div>

  <!-- Speech input (text fallback injected here) -->
  <div class="machine__speech-area"></div>

  <!-- Buttons -->
  <div class="machine__buttons">
    <button
      id="btn-call"
      class="btn-call"
      type="button"
      aria-label="Call the shop"
      title="Press to call"
    >📞</button>
    <button
      id="btn-hangup"
      class="btn-hangup"
      type="button"
      aria-label="Hang up"
      title="Hang up"
      disabled
    >📵</button>
  </div>

  <!-- Nav -->
  <nav class="machine__nav" aria-label="App navigation">
    <button id="btn-owner" type="button" aria-label="Open messages">🗂 Messages</button>
    <button id="btn-settings" type="button" aria-label="Open settings">⚙ Settings</button>
  </nav>
</div>
`;
}
