import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { validate, parseTurnResponse, ParseError } from "../worker/src/validator";
import type { TurnResponse } from "../shared/types";

// ---------------------------------------------------------------------------
// Unit tests: validate()
// ---------------------------------------------------------------------------

const validResponse: TurnResponse = {
  bellaText: "Hello! May I have your name?",
  intent: "asking_name",
  extract: {},
  endCall: false,
};

const fullResponse: TurnResponse = {
  bellaText: "Perfect, the owner will call you back. Have a great day!",
  intent: "farewell",
  extract: {
    callerName: "Jane Smith",
    phone: "541-555-0100",
    reason: "Oil change inquiry",
    urgency: "normal",
    suggestedReply: "Call Jane back about an oil change.",
  },
  endCall: true,
};

describe("validate()", () => {
  it("accepts a minimal valid TurnResponse", () => {
    expect(validate(validResponse)).toBe(true);
  });

  it("accepts a fully-populated TurnResponse", () => {
    expect(validate(fullResponse)).toBe(true);
  });

  it("rejects when bellaText is missing", () => {
    const { bellaText: _omit, ...rest } = validResponse;
    expect(validate(rest)).toBe(false);
  });

  it("rejects when intent is missing", () => {
    const { intent: _omit, ...rest } = validResponse;
    expect(validate(rest)).toBe(false);
  });

  it("rejects when extract is missing", () => {
    const { extract: _omit, ...rest } = validResponse;
    expect(validate(rest)).toBe(false);
  });

  it("rejects when endCall is missing", () => {
    const { endCall: _omit, ...rest } = validResponse;
    expect(validate(rest)).toBe(false);
  });

  it("rejects an unknown intent value", () => {
    expect(validate({ ...validResponse, intent: "dancing" })).toBe(false);
  });

  it("rejects when bellaText is empty string", () => {
    expect(validate({ ...validResponse, bellaText: "" })).toBe(false);
  });

  it("rejects when bellaText exceeds 300 chars", () => {
    expect(validate({ ...validResponse, bellaText: "a".repeat(301) })).toBe(false);
  });

  it("rejects when endCall is a string instead of boolean", () => {
    expect(validate({ ...validResponse, endCall: "true" })).toBe(false);
  });

  it("rejects extra top-level fields", () => {
    expect(validate({ ...validResponse, extraField: "oops" })).toBe(false);
  });

  it("rejects extra fields inside extract", () => {
    expect(
      validate({ ...validResponse, extract: { callerName: "Joe", unknownField: 42 } })
    ).toBe(false);
  });

  it("rejects an invalid urgency value inside extract", () => {
    expect(
      validate({ ...validResponse, extract: { urgency: "critical" } })
    ).toBe(false);
  });

  it("accepts all valid intent values", () => {
    const intents = [
      "greeting",
      "asking_name",
      "asking_reason",
      "asking_number",
      "confirming_number",
      "out_of_scope",
      "farewell",
    ] as const;
    for (const intent of intents) {
      expect(validate({ ...validResponse, intent })).toBe(true);
    }
  });

  it("accepts all valid urgency values", () => {
    for (const urgency of ["low", "normal", "urgent"] as const) {
      expect(validate({ ...validResponse, extract: { urgency } })).toBe(true);
    }
  });

  it("rejects null", () => {
    expect(validate(null)).toBe(false);
  });

  it("rejects a plain string", () => {
    expect(validate("hello")).toBe(false);
  });

  it("rejects an array", () => {
    expect(validate([])).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Unit tests: parseTurnResponse()
// ---------------------------------------------------------------------------

describe("parseTurnResponse()", () => {
  it("parses valid JSON string", () => {
    const result = parseTurnResponse(JSON.stringify(validResponse));
    expect(result).toEqual(validResponse);
  });

  it("strips markdown code fences", () => {
    const fenced = "```json\n" + JSON.stringify(validResponse) + "\n```";
    expect(parseTurnResponse(fenced)).toEqual(validResponse);
  });

  it("strips plain code fences", () => {
    const fenced = "```\n" + JSON.stringify(validResponse) + "\n```";
    expect(parseTurnResponse(fenced)).toEqual(validResponse);
  });

  it("throws ParseError on empty string", () => {
    expect(() => parseTurnResponse("")).toThrow(ParseError);
  });

  it("throws ParseError on plain prose (not JSON)", () => {
    expect(() => parseTurnResponse("Sure! The name is Jane.")).toThrow(ParseError);
  });

  it("throws ParseError when required field is missing", () => {
    const bad = { bellaText: "Hi", intent: "greeting", endCall: false };
    expect(() => parseTurnResponse(JSON.stringify(bad))).toThrow(ParseError);
  });

  it("throws ParseError when intent is not in enum", () => {
    const bad = { ...validResponse, intent: "unknown_intent" };
    expect(() => parseTurnResponse(JSON.stringify(bad))).toThrow(ParseError);
  });
});

// ---------------------------------------------------------------------------
// Property-based: validate() never throws
// ---------------------------------------------------------------------------

describe("property: validate() never throws on arbitrary input", () => {
  it("handles any JSON value without throwing", () => {
    fc.assert(
      fc.property(
        fc.jsonValue(),
        (value) => {
          let threw = false;
          try {
            validate(value);
          } catch {
            threw = true;
          }
          expect(threw).toBe(false);
        }
      ),
      { numRuns: 1000 }
    );
  });
});
