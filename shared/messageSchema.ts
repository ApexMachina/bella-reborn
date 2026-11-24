// JSON Schema for TurnResponse — used by the Worker validator and tests.
// Draft-07 compatible; validated by the hand-written validator in worker/src/validator.ts.

export const turnResponseSchema = {
  $schema: "http://json-schema.org/draft-07/schema#",
  type: "object",
  required: ["bellaText", "intent", "extract", "endCall"],
  additionalProperties: false,
  properties: {
    bellaText: { type: "string", minLength: 1, maxLength: 300 },
    intent: {
      type: "string",
      enum: [
        "greeting",
        "asking_name",
        "asking_reason",
        "asking_number",
        "confirming_number",
        "out_of_scope",
        "farewell",
      ],
    },
    extract: {
      type: "object",
      additionalProperties: false,
      properties: {
        callerName: { type: "string" },
        phone: { type: "string" },
        reason: { type: "string" },
        urgency: { type: "string", enum: ["low", "normal", "urgent"] },
        suggestedReply: { type: "string" },
      },
    },
    endCall: { type: "boolean" },
  },
} as const;
