import type { LLMProvider } from "./interface";
import type { ConversationTurn, TurnResponse } from "../../../shared/types";

/**
 * Deterministic mock provider for automated tests.
 * Runs through a scripted conversation: greeting → ask name → ask number → confirm → farewell.
 * No network calls; always returns valid TurnResponse JSON.
 */

type ScriptStep = Omit<TurnResponse, "extract"> & { extract: Partial<TurnResponse["extract"]> };

const SCRIPT: ScriptStep[] = [
  {
    bellaText: "Thank you for calling! May I have your name?",
    intent: "asking_name",
    extract: {},
    endCall: false,
  },
  {
    bellaText: "Great! And what can I help you with today?",
    intent: "asking_reason",
    extract: { callerName: "Test Caller" },
    endCall: false,
  },
  {
    bellaText: "Got it. What's the best number to reach you?",
    intent: "asking_number",
    extract: { callerName: "Test Caller", reason: "Test reason" },
    endCall: false,
  },
  {
    bellaText: "I have 555-1234 — does that sound right?",
    intent: "confirming_number",
    extract: { callerName: "Test Caller", reason: "Test reason", phone: "555-1234" },
    endCall: false,
  },
  {
    bellaText: "Perfect. The owner will give you a call back soon. Have a great day!",
    intent: "farewell",
    extract: {
      callerName: "Test Caller",
      reason: "Test reason",
      phone: "555-1234",
      urgency: "normal",
      suggestedReply: "Call back Test Caller about their inquiry.",
    },
    endCall: true,
  },
];

export class MockProvider implements LLMProvider {
  private stepIndex = 0;

  async complete(
    _systemPrompt: string,
    history: ConversationTurn[],
    signal?: AbortSignal
  ): Promise<string> {
    if (signal?.aborted) {
      throw new DOMException("The operation was aborted", "AbortError");
    }
    // Advance based on how many Bella turns have already been spoken.
    const bellaTurns = history.filter((t) => t.role === "bella").length;
    const idx = Math.min(bellaTurns, SCRIPT.length - 1);
    const step = SCRIPT[idx];
    return JSON.stringify(step);
  }
}
