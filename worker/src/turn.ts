import type { LLMProvider } from "./providers/interface";
import type { TurnRequest, TurnResponse, ConversationTurn } from "../../shared/types";
import { buildSystemPrompt } from "./systemPrompt";
import { parseTurnResponse, ParseError } from "./validator";

export type TurnResult =
  | { ok: true; response: TurnResponse }
  | { ok: false; status: number; error: string; detail: string };

/**
 * The shared brain for POST /api/turn and the phone path.
 * Pass an AbortSignal so a Conversation Relay interrupt can cancel the
 * provider call and skip the retry.
 */
export async function executeTurn(
  req: TurnRequest,
  provider: LLMProvider,
  signal?: AbortSignal
): Promise<TurnResult> {
  if (signal?.aborted) return cancelled();

  const systemPrompt = buildSystemPrompt(req.shopConfig);
  const history: ConversationTurn[] = [
    ...req.history,
    { role: "caller", text: req.callerUtterance },
  ];

  let raw: string;
  try {
    raw = await provider.complete(systemPrompt, history, signal);
  } catch (e) {
    if (signal?.aborted || isAbortError(e)) return cancelled();
    return {
      ok: false,
      status: 503,
      error: "unavailable",
      detail: `LLM provider unreachable: ${(e as Error).message}`,
    };
  }
  if (signal?.aborted) return cancelled();

  try {
    return { ok: true, response: parseTurnResponse(raw) };
  } catch (firstErr) {
    if (!(firstErr instanceof ParseError)) {
      return { ok: false, status: 500, error: "provider_error", detail: "Unexpected error parsing LLM response" };
    }
  }

  if (signal?.aborted) return cancelled();

  const retryHistory: ConversationTurn[] = [
    ...history,
    { role: "bella", text: raw },
    {
      role: "caller",
      text: "Your last response was not valid JSON matching the schema. Try again.",
    },
  ];

  let rawRetry: string;
  try {
    rawRetry = await provider.complete(systemPrompt, retryHistory, signal);
  } catch (e) {
    if (signal?.aborted || isAbortError(e)) return cancelled();
    return {
      ok: false,
      status: 503,
      error: "unavailable",
      detail: `LLM provider unreachable on retry: ${(e as Error).message}`,
    };
  }
  if (signal?.aborted) return cancelled();

  try {
    return { ok: true, response: parseTurnResponse(rawRetry) };
  } catch {
    return { ok: false, status: 422, error: "parse_failure", detail: "LLM output invalid after retry" };
  }
}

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
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse(400, "bad_request", "Invalid JSON body");
  }

  if (!isTurnRequest(body)) {
    return errorResponse(400, "bad_request", "Request body does not match TurnRequest schema");
  }

  const result = await executeTurn(body, provider);
  if (!result.ok) return errorResponse(result.status, result.error, result.detail);
  return jsonResponse(200, result.response);
}

function cancelled(): TurnResult {
  return { ok: false, status: 499, error: "cancelled", detail: "Turn cancelled" };
}

function isAbortError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "name" in error && (error as { name: string }).name === "AbortError";
}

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
