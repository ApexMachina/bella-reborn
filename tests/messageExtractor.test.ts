import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { buildMessageRecord } from "../web/src/owner/messageExtractor";
import type { ConversationTurn, Urgency } from "../shared/types";

// ---------------------------------------------------------------------------
// Unit tests: Extract → MessageRecord mapping
// ---------------------------------------------------------------------------

const sampleTranscript: ConversationTurn[] = [
  { role: "bella", text: "Thanks for calling! May I have your name?" },
  { role: "caller", text: "Jane Smith" },
  { role: "bella", text: "What can I help you with?" },
  { role: "caller", text: "I need an oil change." },
];

describe("buildMessageRecord()", () => {
  it("maps all extract fields to the record", () => {
    const extract = {
      callerName: "Jane Smith",
      phone: "541-555-0100",
      reason: "Oil change inquiry",
      urgency: "normal" as Urgency,
      suggestedReply: "Call Jane back about an oil change.",
    };
    const record = buildMessageRecord(extract, sampleTranscript);
    expect(record.callerName).toBe("Jane Smith");
    expect(record.phone).toBe("541-555-0100");
    expect(record.reason).toBe("Oil change inquiry");
    expect(record.urgency).toBe("normal");
    expect(record.suggestedReply).toBe("Call Jane back about an oil change.");
  });

  it("produces a valid ISO 8601 timestamp", () => {
    const record = buildMessageRecord({}, []);
    expect(record.timestamp).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/
    );
  });

  it("produces a UUID id", () => {
    const record = buildMessageRecord({}, []);
    expect(record.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
    );
  });

  it("generates unique ids on each call", () => {
    const a = buildMessageRecord({}, []);
    const b = buildMessageRecord({}, []);
    expect(a.id).not.toBe(b.id);
  });

  it("sets handled to false", () => {
    const record = buildMessageRecord({}, sampleTranscript);
    expect(record.handled).toBe(false);
  });

  it("copies the transcript verbatim", () => {
    const record = buildMessageRecord({}, sampleTranscript);
    expect(record.transcript).toEqual(sampleTranscript);
  });

  it("does not mutate the original transcript", () => {
    const transcript = [...sampleTranscript];
    const record = buildMessageRecord({}, transcript);
    record.transcript.push({ role: "caller", text: "extra" });
    expect(transcript).toHaveLength(sampleTranscript.length);
  });

  it("falls back to 'Unknown' when callerName is absent", () => {
    const record = buildMessageRecord({ phone: "555-0101" }, []);
    expect(record.callerName).toBe("Unknown");
  });

  it("falls back to 'Unknown' when callerName is whitespace only", () => {
    const record = buildMessageRecord({ callerName: "   " }, []);
    expect(record.callerName).toBe("Unknown");
  });

  it("falls back to 'normal' urgency when urgency is absent", () => {
    const record = buildMessageRecord({}, []);
    expect(record.urgency).toBe("normal");
  });

  it("falls back to 'normal' urgency when urgency is invalid", () => {
    const record = buildMessageRecord({ urgency: "critical" as Urgency }, []);
    expect(record.urgency).toBe("normal");
  });

  it("preserves phone digits exactly", () => {
    const phone = "5415550100";
    const record = buildMessageRecord({ phone }, []);
    expect(record.phone).toBe(phone);
  });

  it("trims callerName whitespace", () => {
    const record = buildMessageRecord({ callerName: "  Bob  " }, []);
    expect(record.callerName).toBe("Bob");
  });
});

// ---------------------------------------------------------------------------
// Property-based tests
// ---------------------------------------------------------------------------

describe("property: buildMessageRecord round-trip fidelity", () => {
  const urgencyArb = fc.constantFrom("low" as Urgency, "normal" as Urgency, "urgent" as Urgency);

  it("phone digits survive extraction unchanged", () => {
    fc.assert(
      fc.property(
        fc.stringMatching(/^[0-9\-\s().+]{1,20}$/),
        (phone) => {
          const record = buildMessageRecord({ phone }, []);
          expect(record.phone).toBe(phone);
        }
      ),
      { numRuns: 300 }
    );
  });

  it("callerName is trimmed but not otherwise modified", () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 80 }).filter((s) => s.trim().length > 0),
        (name) => {
          const record = buildMessageRecord({ callerName: name }, []);
          expect(record.callerName).toBe(name.trim());
        }
      ),
      { numRuns: 300 }
    );
  });

  it("urgency is always one of low | normal | urgent", () => {
    fc.assert(
      fc.property(urgencyArb, (urgency) => {
        const record = buildMessageRecord({ urgency }, []);
        expect(["low", "normal", "urgent"]).toContain(record.urgency);
      }),
      { numRuns: 100 }
    );
  });

  it("urgency falls back to normal for any invalid value", () => {
    fc.assert(
      fc.property(
        fc.string().filter((s) => s !== "low" && s !== "normal" && s !== "urgent"),
        (badUrgency) => {
          const record = buildMessageRecord({ urgency: badUrgency as Urgency }, []);
          expect(record.urgency).toBe("normal");
        }
      ),
      { numRuns: 300 }
    );
  });

  it("timestamp is always ISO 8601 UTC", () => {
    fc.assert(
      fc.property(fc.constant(null), () => {
        const record = buildMessageRecord({}, []);
        expect(record.timestamp).toMatch(
          /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/
        );
      }),
      { numRuns: 50 }
    );
  });

  it("id matches UUID v4 pattern on every call", () => {
    fc.assert(
      fc.property(fc.constant(null), () => {
        const record = buildMessageRecord({}, []);
        expect(record.id).toMatch(
          /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
        );
      }),
      { numRuns: 50 }
    );
  });
});
