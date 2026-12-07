// Shared types used by both the browser and the Worker.

// ---------------------------------------------------------------------------
// Call state machine
// ---------------------------------------------------------------------------

export type CallState =
  | "idle"
  | "ringing"
  | "greeting"
  | "listening"
  | "thinking"
  | "speaking"
  | "confirming"
  | "ended";

export type CallEvent =
  | { type: "CALL_PRESSED" }
  | { type: "RING_DONE" }
  | { type: "SPEECH_END"; next?: "listening" | "ended" }
  | { type: "SPEECH_RESULT"; text: string }
  | { type: "SILENCE_TIMEOUT"; attempt: 1 | 2 }
  | { type: "TURN_OK"; response: TurnResponse }
  | { type: "TURN_ERROR" }
  | { type: "CALL_AGAIN" }
  | { type: "HANG_UP" }
  | { type: "INTERRUPTED" };

// ---------------------------------------------------------------------------
// LLM contract
// ---------------------------------------------------------------------------

export type TurnIntent =
  | "greeting"
  | "asking_name"
  | "asking_reason"
  | "asking_number"
  | "confirming_number"
  | "out_of_scope"
  | "farewell";

export type Urgency = "low" | "normal" | "urgent";

export interface Extract {
  callerName: string;
  phone: string;
  reason: string;
  urgency: Urgency;
  suggestedReply: string;
}

export interface TurnResponse {
  bellaText: string;
  intent: TurnIntent;
  extract: Partial<Extract>;
  endCall: boolean;
}

export interface ConversationTurn {
  role: "bella" | "caller";
  text: string;
}

export interface TurnRequest {
  shopConfig: ShopConfig;
  history: ConversationTurn[];
  callerUtterance: string;
}

// ---------------------------------------------------------------------------
// Shop configuration
// ---------------------------------------------------------------------------

export interface ShopConfig {
  name: string;
  hours: string;
  services: string[];
  greeting: string;
  voiceName?: string;
}

// ---------------------------------------------------------------------------
// Message storage
// ---------------------------------------------------------------------------

export interface MessageRecord {
  id: string;
  timestamp: string;
  callerName: string;
  phone: string;
  reason: string;
  urgency: Urgency;
  suggestedReply: string;
  transcript: ConversationTurn[];
  handled: boolean;
}
