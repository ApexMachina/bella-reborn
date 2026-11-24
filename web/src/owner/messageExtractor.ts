/**
 * Converts a completed-call extract into a persisted MessageRecord.
 *
 * This module is a pure function with no side effects — the callController
 * calls it and then writes the result to localStorage.
 */

import type { Extract, MessageRecord, ConversationTurn, Urgency } from "../../../shared/types";

/** Fields gathered across the conversation; all optional until the call ends. */
export type PartialExtract = Partial<Extract>;

/**
 * Build a MessageRecord from the final extract and transcript.
 * Missing extract fields fall back to safe defaults.
 */
export function buildMessageRecord(
  extract: PartialExtract,
  transcript: ConversationTurn[]
): MessageRecord {
  const urgency: Urgency = isValidUrgency(extract.urgency) ? extract.urgency : "normal";

  return {
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    callerName: (extract.callerName ?? "").trim() || "Unknown",
    phone: extract.phone ?? "",
    reason: extract.reason ?? "",
    urgency,
    suggestedReply: extract.suggestedReply ?? "",
    transcript: [...transcript],
    handled: false,
  };
}

function isValidUrgency(value: unknown): value is Urgency {
  return value === "low" || value === "normal" || value === "urgent";
}
