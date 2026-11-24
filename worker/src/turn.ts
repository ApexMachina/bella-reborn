import type { LLMProvider } from "./providers/interface";
import type { TurnRequest, TurnResponse, ConversationTurn } from "../../shared/types";
import { buildSystemPrompt } from "./systemPrompt";
import { parseTurnResponse, ParseError } from "./validator";

/**
 * Handles POST /api/turn.
 *
 * Flow:
 *   1. Parse and validate the incoming TurnRequest.
 *   2. Build the system prompt from the shop config.
 *   3. Call the LLM provider with full conversation history.
 *   4. Validate the LLM response; retry once on parse failure.
 *   5. Return a typed TurnResponse or an HTTP error.
 */
export async function handleTurn(
  request: Request,
  provider: LLMProvider
): Promise<Response> {
  // -------------------------------------------------------------------------
  // 1. Parse request body
  // -------------------------------------------------------------------------
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse(400, "bad_request", "Invalid JSON body");
  }

  if (!isTurnRequest(body)) {
    return errorResponse(400, "bad_request", "Request body does not match TurnRequest schema");
  }

  const req = body as TurnRequest;

  // -------------------------------------------------------------------------
  // 2. Build system prompt
  // -------------------------------------------------------------------------
  const systemPrompt = buildSystemPrompt(req.shopConfig);

  // -------------------------------------------------------------------------
  // 3. Build conversation history for the LLM
  //    Append the latest caller utterance as the last user turn.
  // -------------------------------------------------------------------------
  const history: ConversationTurn[] = [
    ...req.history,
    { role: "caller", text: req.callerUtterance },
  ];

  // -------------------------------------------------------------------------
  // 4. Call LLM provider (with one retry on parse failure)
  // -------------------------------------------------------------------------
  let raw: string;
  try {
    raw = await provider.complete(systemPrompt, history);
  } catch (e) {
    return errorResponse(503, "unavailable", `LLM provider unreachable: ${(e as Error).message}`);
  }

  // First parse attempt.
  let turnResponse: TurnResponse;
  try {
    turnResponse = parseTurnResponse(raw);
  } catch (firstErr) {
    if (!(firstErr instanceof ParseError)) {
      return errorResponse(500, "provider_error", "Unexpected error parsing LLM response");
    }

    // Retry: tell the model its last response was invalid.
    const retryHistory: ConversationTurn[] = [
      ...history,
      { role: "bella", text: raw }, // the bad output
      {
        role: "caller",
        text: "Your last response was not valid JSON matching the schema. Try again.",
      },
    ];

    let rawRetry: string;
    try {
      rawRetry = await provider.complete(systemPrompt, retryHistory);
    } catch (e) {
      return errorResponse(503, "unavailable", `LLM provider unreachable on retry: ${(e as Error).message}`);
    }

    try {
      turnResponse = parseTurnResponse(rawRetry);
    } catch {
      return errorResponse(422, "parse_failure", "LLM output invalid after retry");
    }
  }

  // -------------------------------------------------------------------------
  // 5. Return success
  // -------------------------------------------------------------------------
  return jsonResponse(200, turnResponse);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function isTurnRequest(value: unknown): value is TurnRequest {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;

  if (typeof v.callerUtterance !== "string") return false;
  if (!Array.isArray(v.history)) return false;
  if (typeof v.shopConfig !== "object" || v.shopConfig === null) return false;

  const sc = v.shopConfig as Record<string, unknown>;
  if (typeof sc.name !== "string") return false;
  if (typeof sc.hours !== "string") return false;
  if (!Array.isArray(sc.services)) return false;
  if (typeof sc.greeting !== "string") return false;

  return true;
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
    },
  });
}

function errorResponse(status: number, error: string, detail: string): Response {
  return jsonResponse(status, { error, detail });
}
