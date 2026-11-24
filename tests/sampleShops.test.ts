import { describe, it, expect } from "vitest";
import { SAMPLE_SHOPS } from "../web/src/settings/sampleShops";
import { MockProvider } from "../worker/src/providers/mock";
import { buildSystemPrompt } from "../worker/src/systemPrompt";
import { parseTurnResponse } from "../worker/src/validator";
import { buildMessageRecord } from "../web/src/owner/messageExtractor";
import type { ShopConfig, ConversationTurn, TurnResponse, Urgency } from "../shared/types";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Simulate a full scripted call using MockProvider and return a MessageRecord.
 * Runs synchronously (no real network or speech).
 */
async function runScriptedCall(shopConfig: ShopConfig) {
  const provider = new MockProvider();
  const systemPrompt = buildSystemPrompt(shopConfig);
  const history: ConversationTurn[] = [];
  let lastResponse: TurnResponse | null = null;

  // Simulate up to 10 turns to avoid an infinite loop.
  for (let turn = 0; turn < 10; turn++) {
    const callerUtterance = "Hello"; // stand-in caller reply
    const historyForLLM: ConversationTurn[] = [
      ...history,
      { role: "caller", text: callerUtterance },
    ];

    const raw = await provider.complete(systemPrompt, historyForLLM);
    const response = parseTurnResponse(raw);
    lastResponse = response;

    history.push({ role: "caller", text: callerUtterance });
    history.push({ role: "bella", text: response.bellaText });

    if (response.endCall) break;
  }

  if (!lastResponse) throw new Error("No LLM response produced");

  return buildMessageRecord(lastResponse.extract as Partial<{
    callerName: string;
    phone: string;
    reason: string;
    urgency: Urgency;
    suggestedReply: string;
  }>, history);
}

// ---------------------------------------------------------------------------
// ShopConfig validity
// ---------------------------------------------------------------------------

describe("SAMPLE_SHOPS validity", () => {
  it("exports exactly three presets", () => {
    expect(SAMPLE_SHOPS).toHaveLength(3);
  });

  for (let i = 0; i < 3; i++) {
    describe(`preset ${i}`, () => {
      it("has a non-empty name", () => {
        expect(typeof SAMPLE_SHOPS[i].name).toBe("string");
        expect(SAMPLE_SHOPS[i].name.length).toBeGreaterThan(0);
      });

      it("has a non-empty hours string", () => {
        expect(typeof SAMPLE_SHOPS[i].hours).toBe("string");
        expect(SAMPLE_SHOPS[i].hours.length).toBeGreaterThan(0);
      });

      it("has a non-empty services array", () => {
        expect(Array.isArray(SAMPLE_SHOPS[i].services)).toBe(true);
        expect(SAMPLE_SHOPS[i].services.length).toBeGreaterThan(0);
      });

      it("has a non-empty greeting", () => {
        expect(typeof SAMPLE_SHOPS[i].greeting).toBe("string");
        expect(SAMPLE_SHOPS[i].greeting.length).toBeGreaterThan(0);
      });
    });
  }

  it("each preset has a unique shop name", () => {
    const names = SAMPLE_SHOPS.map((s) => s.name);
    const unique = new Set(names);
    expect(unique.size).toBe(names.length);
  });
});

// ---------------------------------------------------------------------------
// Integration: scripted call produces a valid MessageRecord
// ---------------------------------------------------------------------------

describe("scripted call with mock provider", () => {
  for (const shop of SAMPLE_SHOPS) {
    describe(shop.name, () => {
      it("produces a MessageRecord with all required fields", async () => {
        const record = await runScriptedCall(shop);

        // Structural checks.
        expect(record.id).toMatch(
          /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
        );
        expect(record.timestamp).toMatch(
          /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/
        );
        expect(["low", "normal", "urgent"]).toContain(record.urgency);
        expect(typeof record.callerName).toBe("string");
        expect(typeof record.phone).toBe("string");
        expect(typeof record.reason).toBe("string");
        expect(typeof record.suggestedReply).toBe("string");
        expect(Array.isArray(record.transcript)).toBe(true);
        expect(typeof record.handled).toBe("boolean");
        expect(record.handled).toBe(false);
      });

      it("has a non-empty transcript", async () => {
        const record = await runScriptedCall(shop);
        expect(record.transcript.length).toBeGreaterThan(0);
      });

      it("transcript contains both bella and caller turns", async () => {
        const record = await runScriptedCall(shop);
        const roles = record.transcript.map((t) => t.role);
        expect(roles).toContain("bella");
        expect(roles).toContain("caller");
      });

      it("callerName matches mock provider script", async () => {
        const record = await runScriptedCall(shop);
        // MockProvider fills in "Test Caller" by step 2.
        expect(record.callerName).toBe("Test Caller");
      });

      it("phone matches mock provider script", async () => {
        const record = await runScriptedCall(shop);
        expect(record.phone).toBe("555-1234");
      });
    });
  }
});

// ---------------------------------------------------------------------------
// buildSystemPrompt incorporates shop config
// ---------------------------------------------------------------------------

describe("buildSystemPrompt", () => {
  it("includes the shop name", () => {
    const prompt = buildSystemPrompt(SAMPLE_SHOPS[0]);
    expect(prompt).toContain(SAMPLE_SHOPS[0].name);
  });

  it("includes the shop hours", () => {
    const prompt = buildSystemPrompt(SAMPLE_SHOPS[1]);
    expect(prompt).toContain(SAMPLE_SHOPS[1].hours);
  });

  it("includes each service", () => {
    const shop = SAMPLE_SHOPS[2];
    const prompt = buildSystemPrompt(shop);
    for (const svc of shop.services) {
      expect(prompt).toContain(svc);
    }
  });

  it("contains the JSON schema", () => {
    const prompt = buildSystemPrompt(SAMPLE_SHOPS[0]);
    expect(prompt).toContain("bellaText");
    expect(prompt).toContain("endCall");
    expect(prompt).toContain("intent");
  });

  it("contains the core rules about not booking or quoting prices", () => {
    const prompt = buildSystemPrompt(SAMPLE_SHOPS[0]);
    // Rules must be present (content not form matters).
    expect(prompt.toLowerCase()).toContain("book");
    expect(prompt.toLowerCase()).toContain("price");
    expect(prompt.toLowerCase()).toContain("owner will");
  });

  it("states that Bella is an AI", () => {
    const prompt = buildSystemPrompt(SAMPLE_SHOPS[0]);
    expect(prompt.toLowerCase()).toContain("ai");
  });
});
