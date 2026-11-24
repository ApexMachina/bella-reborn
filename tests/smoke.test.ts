import { describe, it, expect } from "vitest";
import { turnResponseSchema } from "../shared/messageSchema";

describe("scaffold smoke", () => {
  it("turnResponseSchema has required fields", () => {
    expect(turnResponseSchema.required).toContain("bellaText");
    expect(turnResponseSchema.required).toContain("intent");
    expect(turnResponseSchema.required).toContain("extract");
    expect(turnResponseSchema.required).toContain("endCall");
  });

  it("intent enum contains all seven values", () => {
    const intents = turnResponseSchema.properties.intent.enum;
    expect(intents).toHaveLength(7);
    expect(intents).toContain("greeting");
    expect(intents).toContain("farewell");
  });
});
