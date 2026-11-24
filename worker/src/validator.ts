import Ajv from "ajv";
import { turnResponseSchema } from "../../shared/messageSchema";
import type { TurnResponse } from "../../shared/types";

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

const ajv = new Ajv({ allErrors: false });
const validateFn = ajv.compile(turnResponseSchema);

/**
 * Validate an arbitrary value against the TurnResponse JSON schema.
 * Returns true if valid, false otherwise. Never throws.
 */
export function validate(value: unknown): value is TurnResponse {
  try {
    return validateFn(value) as boolean;
  } catch {
    return false;
  }
}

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
    const errors = validateFn.errors
      ? validateFn.errors.map((e) => `${e.instancePath} ${e.message}`).join("; ")
      : "unknown";
    throw new ParseError(`Schema validation failed: ${errors}`);
  }

  return parsed as TurnResponse;
}
