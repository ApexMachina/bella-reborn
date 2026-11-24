import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { postTurn, TurnApiError } from "../web/src/call/apiClient";
import type { TurnRequest, TurnResponse } from "../shared/types";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const sampleRequest: TurnRequest = {
  shopConfig: {
    name: "Ridgeline Auto Repair",
    hours: "Mon–Fri 8 am–5 pm",
    services: ["oil change", "brakes"],
    greeting: "Thanks for calling Ridgeline!",
  },
  history: [],
  callerUtterance: "Hi, I need an oil change.",
};

const sampleResponse: TurnResponse = {
  bellaText: "Sure! May I have your name?",
  intent: "asking_name",
  extract: {},
  endCall: false,
};

// ---------------------------------------------------------------------------
// fetch mock utilities
// ---------------------------------------------------------------------------

function mockFetch(status: number, body: unknown) {
  return vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  } as Response);
}

function mockFetchNetworkError(message = "Failed to fetch") {
  return vi.fn().mockRejectedValue(new TypeError(message));
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("postTurn()", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("resolves with TurnResponse on 200", async () => {
    vi.stubGlobal("fetch", mockFetch(200, sampleResponse));
    const result = await postTurn(sampleRequest, "https://worker.example.com/api/turn");
    expect(result).toEqual(sampleResponse);
  });

  it("throws TurnApiError with code parse_failure on 422", async () => {
    vi.stubGlobal("fetch", mockFetch(422, { error: "parse_failure" }));
    await expect(postTurn(sampleRequest, "https://worker.example.com/api/turn")).rejects.toThrow(
      TurnApiError
    );
    await expect(postTurn(sampleRequest, "https://worker.example.com/api/turn"))
      .rejects.toMatchObject({ code: "parse_failure", status: 422 });
  });

  it("throws TurnApiError with code worker_error on 500", async () => {
    vi.stubGlobal("fetch", mockFetch(500, { error: "provider_error", detail: "LLM unreachable" }));
    await expect(postTurn(sampleRequest, "https://worker.example.com/api/turn")).rejects.toThrow(
      TurnApiError
    );
    await expect(postTurn(sampleRequest, "https://worker.example.com/api/turn"))
      .rejects.toMatchObject({ code: "worker_error", status: 500 });
  });

  it("throws TurnApiError with code worker_error on 503", async () => {
    vi.stubGlobal("fetch", mockFetch(503, { error: "unavailable" }));
    await expect(postTurn(sampleRequest, "https://worker.example.com/api/turn"))
      .rejects.toMatchObject({ code: "worker_error", status: 503 });
  });

  it("throws TurnApiError with code worker_error on 400", async () => {
    vi.stubGlobal("fetch", mockFetch(400, { error: "bad_request" }));
    await expect(postTurn(sampleRequest, "https://worker.example.com/api/turn"))
      .rejects.toMatchObject({ code: "worker_error", status: 400 });
  });

  it("throws TurnApiError with code network_error on fetch rejection", async () => {
    vi.stubGlobal("fetch", mockFetchNetworkError("Failed to fetch"));
    await expect(postTurn(sampleRequest, "https://worker.example.com/api/turn")).rejects.toThrow(
      TurnApiError
    );
    await expect(postTurn(sampleRequest, "https://worker.example.com/api/turn"))
      .rejects.toMatchObject({ code: "network_error", status: null });
  });

  it("sends POST with Content-Type application/json", async () => {
    const mockFn = mockFetch(200, sampleResponse);
    vi.stubGlobal("fetch", mockFn);
    await postTurn(sampleRequest, "https://worker.example.com/api/turn");
    expect(mockFn).toHaveBeenCalledWith(
      "https://worker.example.com/api/turn",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ "Content-Type": "application/json" }),
        body: expect.any(String),
      })
    );
  });

  it("serialises the TurnRequest in the body", async () => {
    const mockFn = mockFetch(200, sampleResponse);
    vi.stubGlobal("fetch", mockFn);
    await postTurn(sampleRequest, "https://worker.example.com/api/turn");
    const [, init] = mockFn.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as TurnRequest;
    expect(body.callerUtterance).toBe(sampleRequest.callerUtterance);
    expect(body.shopConfig.name).toBe(sampleRequest.shopConfig.name);
  });
});
