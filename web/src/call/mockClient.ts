/**
 * Browser-side mock turn client.
 *
 * Used when no worker URL is configured (VITE_WORKER_URL is unset).
 * Runs the same scripted conversation as worker/src/providers/mock.ts,
 * but entirely in the browser — no network call needed.
 *
 * This file must NOT import anything from /worker (it may use Node-only APIs).
 */

import type { TurnRequest, TurnResponse, ConversationTurn } from "../../../shared/types";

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
    extract: { callerName: "Demo Caller" },
    endCall: false,
  },
  {
    bellaText: "Got it. What's the best number to reach you?",
    intent: "asking_number",
    extract: { callerName: "Demo Caller", reason: "General inquiry" },
    endCall: false,
  },
  {
    bellaText: "I have 555-0100 — does that sound right?",
    intent: "confirming_number",
    extract: { callerName: "Demo Caller", reason: "General inquiry", phone: "555-0100" },
    endCall: false,
  },
  {
    bellaText: "Perfect! The owner will give you a call back soon. Have a great day!",
    intent: "farewell",
    extract: {
      callerName: "Demo Caller",
      reason: "General inquiry",
      phone: "555-0100",
      urgency: "normal",
      suggestedReply: "Call back Demo Caller about their general inquiry.",
    },
    endCall: true,
  },
];

/**
 * Drop-in replacement for postTurn() that never hits the network.
 * Advances through the SCRIPT based on how many Bella turns are in the history.
 */
export async function mockPostTurn(req: TurnRequest): Promise<TurnResponse> {
  // Brief artificial delay so the UI state transitions are visible.
  await sleep(400);

  const bellaTurns = req.history.filter((t: ConversationTurn) => t.role === "bella").length;
  const idx = Math.min(bellaTurns, SCRIPT.length - 1);
  // Cast: the mock script uses Partial<extract> which is compatible with TurnResponse.
  return SCRIPT[idx] as TurnResponse;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
