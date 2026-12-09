import { describe, expect, it } from "vitest";
import { SchemaError, assertSchema, classificationSchema, parseClassification } from "../src/schema.js";

describe("schema", () => {
  it("rejects an unknown reply label", () => {
    expect(() =>
      parseClassification({
        label: "maybe",
        confidence: 0.5,
        rationale: "This is not a real label at all.",
        signals: ["A signal that is long enough"],
        suggested_next_action: "wait",
      }),
    ).toThrow(SchemaError);
  });

  it("rejects extra fields", () => {
    expect(() =>
      assertSchema(classificationSchema, {
        label: "question",
        confidence: 0.5,
        rationale: "They asked a product question only.",
        signals: ["Asks about setup"],
        suggested_next_action: "answer_question",
        extra: true,
      }),
    ).toThrow(/not allowed/);
  });

  it("accepts a complete classification", () => {
    const parsed = parseClassification({
      label: "unsubscribe",
      confidence: 1,
      rationale: "They asked to be removed from the list.",
      signals: ["Please remove me from this list"],
      suggested_next_action: "suppress",
    });
    expect(parsed.label).toBe("unsubscribe");
    expect(parsed.suggestedNextAction).toBe("suppress");
  });
});
