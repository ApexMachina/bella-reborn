import type { TurnResponse, TurnIntent, Urgency } from "../../shared/types";

/**
 * Typed error thrown when the LLM output cannot be parsed or validated.
 */
export class ParseError extends Error {
  readonly code = "parse_failure";
  constructor(message: string) {
    super(message);
    this.name = "ParseError";
  }
}

// ---------------------------------------------------------------------------
// Allowed enum values (kept in sync with shared/messageSchema.ts)
// ---------------------------------------------------------------------------

const VALID_INTENTS: readonly string[] = [
  "greeting",
  "asking_name",
  "asking_reason",
  "asking_number",
  "confirming_number",
  "out_of_scope",
  "farewell",
];

const VALID_URGENCY: readonly string[] = ["low", "normal", "urgent"];

const TOP_LEVEL_KEYS: readonly string[] = ["bellaText", "intent", "extract", "endCall"];

const EXTRACT_KEYS: readonly string[] = [
  "callerName",
  "phone",
  "reason",
  "urgency",
  "suggestedReply",
];

// ---------------------------------------------------------------------------
// Hand-written validator — no eval / new Function required
// ---------------------------------------------------------------------------

/**
 * Validate an arbitrary value against the TurnResponse schema.
 * Returns true if valid, false otherwise. Never throws.
 */
export function validate(value: unknown): value is TurnResponse {
  try {
    // Must be a plain, non-null object (not an array).
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
      return false;
    }

    const obj = value as Record<string, unknown>;

    // No extra top-level fields.
    for (const key of Object.keys(obj)) {
      if (!TOP_LEVEL_KEYS.includes(key)) return false;
    }

    // bellaText: required string, 1–300 chars.
    if (typeof obj.bellaText !== "string") return false;
    if (obj.bellaText.length < 1 || obj.bellaText.length > 300) return false;

    // intent: required, must be one of the allowed values.
    if (typeof obj.intent !== "string") return false;
    if (!VALID_INTENTS.includes(obj.intent)) return false;

    // endCall: required boolean.
    if (typeof obj.endCall !== "boolean") return false;

    // extract: required plain object (not null, not array).
    if (obj.extract === null || typeof obj.extract !== "object" || Array.isArray(obj.extract)) {
      return false;
    }

    const extract = obj.extract as Record<string, unknown>;

    // No extra fields inside extract.
    for (const key of Object.keys(extract)) {
      if (!EXTRACT_KEYS.includes(key)) return false;
    }

    // All extract fields are optional strings, except urgency which is an enum.
    for (const key of ["callerName", "phone", "reason", "suggestedReply"] as const) {
      if (key in extract && typeof extract[key] !== "string") return false;
    }

    if ("urgency" in extract) {
      if (typeof extract.urgency !== "string") return false;
      if (!VALID_URGENCY.includes(extract.urgency as string)) return false;
    }

    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Parser
// ---------------------------------------------------------------------------

/**
 * Parse a raw LLM output string into a validated TurnResponse.
 * Returns the parsed object or throws ParseError.
 *
 * The retry mechanism lives in turn.ts — this function handles one attempt.
 */
export function parseTurnResponse(raw: string): TurnResponse {
  let parsed: unknown;
  try {
    // Strip markdown code fences some models wrap JSON in.
    const cleaned = raw
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```\s*$/, "")
      .trim();
    parsed = JSON.parse(cleaned);
  } catch (e) {
    throw new ParseError(`JSON.parse failed: ${(e as Error).message}`);
  }

  if (!validate(parsed)) {
    // Describe the first failing check for diagnostics.
    const reason = describeFailure(parsed);
    throw new ParseError(`Schema validation failed: ${reason}`);
  }

  return parsed as TurnResponse;
}

// ---------------------------------------------------------------------------
// Diagnostic helper (best-effort description of why validation failed)
// ---------------------------------------------------------------------------

function describeFailure(value: unknown): string {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return `expected object, got ${value === null ? "null" : Array.isArray(value) ? "array" : typeof value}`;
  }

  const obj = value as Record<string, unknown>;

  for (const key of Object.keys(obj)) {
    if (!TOP_LEVEL_KEYS.includes(key)) return `unexpected field "${key}"`;
  }

  if (typeof obj.bellaText !== "string") return 'bellaText must be a string';
  if (obj.bellaText.length < 1) return 'bellaText must not be empty';
  if (obj.bellaText.length > 300) return `bellaText exceeds 300 chars (${obj.bellaText.length})`;

  if (typeof obj.intent !== "string") return 'intent must be a string';
  if (!VALID_INTENTS.includes(obj.intent as string)) return `unknown intent "${obj.intent}"`;

  if (typeof obj.endCall !== "boolean") return `endCall must be boolean, got ${typeof obj.endCall}`;

  if (obj.extract === undefined) return 'extract is required';
  if (obj.extract === null || typeof obj.extract !== "object" || Array.isArray(obj.extract)) {
    return 'extract must be an object';
  }

  const extract = obj.extract as Record<string, unknown>;

  for (const key of Object.keys(extract)) {
    if (!EXTRACT_KEYS.includes(key)) return `unexpected field in extract: "${key}"`;
  }

  for (const key of ["callerName", "phone", "reason", "suggestedReply"] as const) {
    if (key in extract && typeof extract[key] !== "string") {
      return `extract.${key} must be a string`;
    }
  }

  if ("urgency" in extract) {
    if (!VALID_URGENCY.includes(extract.urgency as string)) {
      return `unknown urgency "${extract.urgency}"`;
    }
  }

  return "unknown";
}
