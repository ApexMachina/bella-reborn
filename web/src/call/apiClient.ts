import type { TurnRequest, TurnResponse } from "../../../shared/types";

/**
 * API client for POST /api/turn.
 *
 * Maps HTTP errors and network failures to a typed TURN_ERROR so that the
 * call state machine can handle them without special-casing fetch semantics.
 */

/** Thrown when the Worker returns an error or the network fails. */
export class TurnApiError extends Error {
  readonly status: number | null;
  readonly code: string;

  constructor(message: string, status: number | null, code: string) {
    super(message);
    this.name = "TurnApiError";
    this.status = status;
    this.code = code;
  }
}

/**
 * Post one conversation turn to the Worker.
 * @param req - The turn request built by callController.
 * @param workerUrl - Base URL of the Cloudflare Worker (defaults to relative "/api/turn").
 * @throws {TurnApiError} on any failure (network, 4xx, 5xx).
 */
export async function postTurn(
  req: TurnRequest,
  workerUrl = "/api/turn"
): Promise<TurnResponse> {
  let response: Response;

  try {
    response = await fetch(workerUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req),
    });
  } catch (networkError) {
    throw new TurnApiError(
      `Network error: ${(networkError as Error).message}`,
      null,
      "network_error"
    );
  }

  if (response.status === 422) {
    throw new TurnApiError("LLM parse failure", 422, "parse_failure");
  }

  if (!response.ok) {
    let detail = "";
    try {
      const body = (await response.json()) as { error?: string; detail?: string };
      detail = body.detail ?? body.error ?? "";
    } catch {
      /* ignore parse failure on error body */
    }
    throw new TurnApiError(
      `Worker error ${response.status}: ${detail}`,
      response.status,
      "worker_error"
    );
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new TurnApiError("Failed to parse success response", response.status, "parse_error");
  }

  // Trust that the Worker has validated the response already;
  // cast to TurnResponse directly.
  return data as TurnResponse;
}
