import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { transition } from "../web/src/call/stateMachine";
import type { CallState, CallEvent, TurnResponse } from "../shared/types";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const mockOkResponse: TurnResponse = {
  bellaText: "Hello!",
  intent: "greeting",
  extract: {},
  endCall: false,
};

const mockEndResponse: TurnResponse = {
  bellaText: "Goodbye!",
  intent: "farewell",
  extract: {},
  endCall: true,
};

const mockConfirmResponse: TurnResponse = {
  bellaText: "I have 555-1234, is that right?",
  intent: "confirming_number",
  extract: { phone: "555-1234" },
  endCall: false,
};

// ---------------------------------------------------------------------------
// Legal transitions
// ---------------------------------------------------------------------------

describe("legal transitions", () => {
  it("idle → ringing on CALL_PRESSED", () => {
    expect(transition("idle", { type: "CALL_PRESSED" })).toBe("ringing");
  });

  it("ringing → greeting on RING_DONE", () => {
    expect(transition("ringing", { type: "RING_DONE" })).toBe("greeting");
  });

  it("ringing → ended on HANG_UP", () => {
    expect(transition("ringing", { type: "HANG_UP" })).toBe("ended");
  });

  it("greeting → listening on SPEECH_END", () => {
    expect(transition("greeting", { type: "SPEECH_END" })).toBe("listening");
  });

  it("greeting → ended on HANG_UP", () => {
    expect(transition("greeting", { type: "HANG_UP" })).toBe("ended");
  });

  it("listening → thinking on SPEECH_RESULT", () => {
    expect(transition("listening", { type: "SPEECH_RESULT", text: "hi" })).toBe("thinking");
  });

  it("listening → speaking on SILENCE_TIMEOUT attempt=1", () => {
    expect(transition("listening", { type: "SILENCE_TIMEOUT", attempt: 1 })).toBe("speaking");
  });

  it("listening → ended on SILENCE_TIMEOUT attempt=2", () => {
    expect(transition("listening", { type: "SILENCE_TIMEOUT", attempt: 2 })).toBe("ended");
  });

  it("listening → ended on HANG_UP", () => {
    expect(transition("listening", { type: "HANG_UP" })).toBe("ended");
  });

  it("thinking → speaking on TURN_OK (normal response)", () => {
    expect(transition("thinking", { type: "TURN_OK", response: mockOkResponse })).toBe("speaking");
  });

  it("thinking → ended on TURN_OK (endCall=true)", () => {
    expect(transition("thinking", { type: "TURN_OK", response: mockEndResponse })).toBe("ended");
  });

  it("thinking → confirming on TURN_OK (confirming_number)", () => {
    expect(transition("thinking", { type: "TURN_OK", response: mockConfirmResponse })).toBe("confirming");
  });

  it("thinking → speaking on TURN_ERROR", () => {
    expect(transition("thinking", { type: "TURN_ERROR" })).toBe("speaking");
  });

  it("thinking → ended on HANG_UP", () => {
    expect(transition("thinking", { type: "HANG_UP" })).toBe("ended");
  });

  it("thinking → listening on INTERRUPTED", () => {
    expect(transition("thinking", { type: "INTERRUPTED" })).toBe("listening");
  });

  it("speaking → listening on SPEECH_END (default)", () => {
    expect(transition("speaking", { type: "SPEECH_END" })).toBe("listening");
  });

  it("speaking → listening on SPEECH_END next=listening", () => {
    expect(transition("speaking", { type: "SPEECH_END", next: "listening" })).toBe("listening");
  });

  it("speaking → ended on SPEECH_END next=ended", () => {
    expect(transition("speaking", { type: "SPEECH_END", next: "ended" })).toBe("ended");
  });

  it("speaking → ended on HANG_UP", () => {
    expect(transition("speaking", { type: "HANG_UP" })).toBe("ended");
  });

  it("speaking → listening on INTERRUPTED", () => {
    expect(transition("speaking", { type: "INTERRUPTED" })).toBe("listening");
  });

  it("confirming → speaking on SPEECH_RESULT (yes)", () => {
    expect(transition("confirming", { type: "SPEECH_RESULT", text: "yes" })).toBe("speaking");
  });

  it("confirming → speaking on SPEECH_RESULT (correction)", () => {
    expect(transition("confirming", { type: "SPEECH_RESULT", text: "no it's 555-9999" })).toBe("speaking");
  });

  it("confirming → speaking on SILENCE_TIMEOUT attempt=1", () => {
    expect(transition("confirming", { type: "SILENCE_TIMEOUT", attempt: 1 })).toBe("speaking");
  });

  it("confirming → ended on SILENCE_TIMEOUT attempt=2", () => {
    expect(transition("confirming", { type: "SILENCE_TIMEOUT", attempt: 2 })).toBe("ended");
  });

  it("confirming → ended on HANG_UP", () => {
    expect(transition("confirming", { type: "HANG_UP" })).toBe("ended");
  });

  it("confirming → listening on INTERRUPTED", () => {
    expect(transition("confirming", { type: "INTERRUPTED" })).toBe("listening");
  });

  it("ended → idle on CALL_AGAIN", () => {
    expect(transition("ended", { type: "CALL_AGAIN" })).toBe("idle");
  });
});

// ---------------------------------------------------------------------------
// Illegal transitions (must throw)
// ---------------------------------------------------------------------------

describe("illegal transitions throw", () => {
  it("idle + RING_DONE throws", () => {
    expect(() => transition("idle", { type: "RING_DONE" })).toThrow();
  });

  it("idle + HANG_UP throws", () => {
    expect(() => transition("idle", { type: "HANG_UP" })).toThrow();
  });

  it("ringing + CALL_PRESSED throws", () => {
    expect(() => transition("ringing", { type: "CALL_PRESSED" })).toThrow();
  });

  it("greeting + CALL_PRESSED throws", () => {
    expect(() => transition("greeting", { type: "CALL_PRESSED" })).toThrow();
  });

  it("listening + RING_DONE throws", () => {
    expect(() => transition("listening", { type: "RING_DONE" })).toThrow();
  });

  it("thinking + CALL_PRESSED throws", () => {
    expect(() => transition("thinking", { type: "CALL_PRESSED" })).toThrow();
  });

  it("speaking + CALL_PRESSED throws", () => {
    expect(() => transition("speaking", { type: "CALL_PRESSED" })).toThrow();
  });

  it("ended + SPEECH_RESULT throws", () => {
    expect(() => transition("ended", { type: "SPEECH_RESULT", text: "hi" })).toThrow();
  });

  it("ended + HANG_UP throws", () => {
    expect(() => transition("ended", { type: "HANG_UP" })).toThrow();
  });

  it("ended + TURN_OK throws", () => {
    expect(() => transition("ended", { type: "TURN_OK", response: mockOkResponse })).toThrow();
  });

  it("idle + INTERRUPTED throws", () => {
    expect(() => transition("idle", { type: "INTERRUPTED" })).toThrow();
  });
});

// ---------------------------------------------------------------------------
// Property-based: transition closure
// A sequence of valid events starting from idle always returns a known CallState.
// ---------------------------------------------------------------------------

const allStates: CallState[] = [
  "idle", "ringing", "greeting", "listening",
  "thinking", "speaking", "confirming", "ended",
];

// A generator of events that are plausible (legal) for the given state.
function legalEventsFor(state: CallState): fc.Arbitrary<CallEvent> {
  switch (state) {
    case "idle":
      return fc.constant({ type: "CALL_PRESSED" } as CallEvent);
    case "ringing":
      return fc.oneof(
        fc.constant({ type: "RING_DONE" } as CallEvent),
        fc.constant({ type: "HANG_UP" } as CallEvent)
      );
    case "greeting":
      return fc.oneof(
        fc.constant({ type: "SPEECH_END" } as CallEvent),
        fc.constant({ type: "HANG_UP" } as CallEvent)
      );
    case "listening":
      return fc.oneof(
        fc.string({ minLength: 1 }).map((t) => ({ type: "SPEECH_RESULT", text: t } as CallEvent)),
        fc.constant({ type: "SILENCE_TIMEOUT", attempt: 1 } as CallEvent),
        fc.constant({ type: "SILENCE_TIMEOUT", attempt: 2 } as CallEvent),
        fc.constant({ type: "HANG_UP" } as CallEvent)
      );
    case "thinking":
      return fc.oneof(
        fc.constant({ type: "TURN_OK", response: mockOkResponse } as CallEvent),
        fc.constant({ type: "TURN_OK", response: mockEndResponse } as CallEvent),
        fc.constant({ type: "TURN_OK", response: mockConfirmResponse } as CallEvent),
        fc.constant({ type: "TURN_ERROR" } as CallEvent),
        fc.constant({ type: "INTERRUPTED" } as CallEvent),
        fc.constant({ type: "HANG_UP" } as CallEvent)
      );
    case "speaking":
      return fc.oneof(
        fc.constant({ type: "SPEECH_END" } as CallEvent),
        fc.constant({ type: "SPEECH_END", next: "listening" } as CallEvent),
        fc.constant({ type: "SPEECH_END", next: "ended" } as CallEvent),
        fc.constant({ type: "INTERRUPTED" } as CallEvent),
        fc.constant({ type: "HANG_UP" } as CallEvent)
      );
    case "confirming":
      return fc.oneof(
        fc.string({ minLength: 1 }).map((t) => ({ type: "SPEECH_RESULT", text: t } as CallEvent)),
        fc.constant({ type: "SILENCE_TIMEOUT", attempt: 1 } as CallEvent),
        fc.constant({ type: "SILENCE_TIMEOUT", attempt: 2 } as CallEvent),
        fc.constant({ type: "INTERRUPTED" } as CallEvent),
        fc.constant({ type: "HANG_UP" } as CallEvent)
      );
    case "ended":
      return fc.constant({ type: "CALL_AGAIN" } as CallEvent);
  }
}

describe("property: transition closure", () => {
  it("valid events always yield a known CallState", () => {
    fc.assert(
      fc.property(
        // Start from a random known state, pick a legal event for it.
        fc.constantFrom(...allStates).chain((state) =>
          legalEventsFor(state).map((event) => ({ state, event }))
        ),
        ({ state, event }) => {
          const next = transition(state, event);
          expect(allStates).toContain(next);
        }
      ),
      { numRuns: 500 }
    );
  });

  it("a sequence of valid transitions from idle never throws and stays in known states", () => {
    fc.assert(
      fc.property(
        // Generate a sequence of up to 10 steps, each step uses the last state.
        fc.integer({ min: 1, max: 10 }),
        (steps) => {
          let state: CallState = "idle";
          for (let i = 0; i < steps; i++) {
            // Synchronously pick one legal event for the current state.
            // We use fc.sample to materialise one value.
            const [event] = fc.sample(legalEventsFor(state), 1);
            state = transition(state, event);
            expect(allStates).toContain(state);
          }
        }
      ),
      { numRuns: 300 }
    );
  });
});
