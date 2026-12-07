import type { CallState, CallEvent, TurnResponse } from "../../../shared/types";

export type { CallState, CallEvent };

/**
 * Pure state transition function.
 * Has no side effects — all side effects live in callController.ts.
 * Throws an Error on illegal transitions.
 *
 * INTERRUPTED is the phone-path barge-in. thinking, speaking, and confirming
 * return to listening. The browser speech events are unchanged.
 */
export function transition(state: CallState, event: CallEvent): CallState {
  switch (state) {
    case "idle":
      if (event.type === "CALL_PRESSED") return "ringing";
      break;

    case "ringing":
      if (event.type === "RING_DONE") return "greeting";
      if (event.type === "HANG_UP") return "ended";
      break;

    case "greeting":
      if (event.type === "SPEECH_END") return "listening";
      if (event.type === "HANG_UP") return "ended";
      break;

    case "listening":
      if (event.type === "SPEECH_RESULT") return "thinking";
      if (event.type === "SILENCE_TIMEOUT") {
        if (event.attempt === 1) return "speaking"; // Bella prompts
        if (event.attempt === 2) return "ended";    // polite end
      }
      if (event.type === "HANG_UP") return "ended";
      break;

    case "thinking":
      if (event.type === "TURN_OK") {
        const r = event.response as TurnResponse;
        if (r.endCall) return "ended";
        if (r.intent === "confirming_number") return "confirming";
        return "speaking";
      }
      if (event.type === "TURN_ERROR") return "speaking"; // canned "say again"
      if (event.type === "INTERRUPTED") return "listening";
      if (event.type === "HANG_UP") return "ended";
      break;

    case "speaking":
      if (event.type === "SPEECH_END") {
        if (event.next === "ended") return "ended";
        return "listening";
      }
      if (event.type === "INTERRUPTED") return "listening";
      if (event.type === "HANG_UP") return "ended";
      break;

    case "confirming":
      if (event.type === "INTERRUPTED") return "listening";
      if (event.type === "SPEECH_RESULT") {
        // Distinguish "yes" from "no / correction" in callController;
        // the state machine simply returns speaking on any result.
        // callController is responsible for passing the right next event.
        return "speaking";
      }
      if (event.type === "SILENCE_TIMEOUT") {
        if (event.attempt === 1) return "speaking";
        if (event.attempt === 2) return "ended";
      }
      if (event.type === "HANG_UP") return "ended";
      break;

    case "ended":
      if (event.type === "CALL_AGAIN") return "idle";
      break;
  }

  throw new Error(
    `Illegal transition: state="${state}" event="${event.type}"`
  );
}
