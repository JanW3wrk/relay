import type { NextAction, ReplyLabel } from "./types.js";

export interface JsonSchema {
  type: "object" | "array" | "string" | "number" | "integer" | "boolean";
  description?: string;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  additionalProperties?: boolean;
  items?: JsonSchema;
  enum?: string[];
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  minItems?: number;
}

export class SchemaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SchemaError";
  }
}

export function assertSchema(schema: JsonSchema, value: unknown, path = "$"): void {
  switch (schema.type) {
    case "object": {
      if (value === null || typeof value !== "object" || Array.isArray(value)) {
        throw new SchemaError(`${path} must be an object`);
      }
      const record = value as Record<string, unknown>;
      const properties = schema.properties ?? {};
      for (const key of schema.required ?? []) {
        if (!(key in record)) throw new SchemaError(`${path}.${key} is required`);
      }
      if (schema.additionalProperties === false) {
        for (const key of Object.keys(record)) {
          if (!(key in properties)) throw new SchemaError(`${path}.${key} is not allowed`);
        }
      }
      for (const [key, child] of Object.entries(properties)) {
        if (key in record) assertSchema(child, record[key], `${path}.${key}`);
      }
      return;
    }
    case "array": {
      if (!Array.isArray(value)) throw new SchemaError(`${path} must be an array`);
      if (schema.minItems !== undefined && value.length < schema.minItems) {
        throw new SchemaError(`${path} must have at least ${schema.minItems} items`);
      }
      if (schema.items) {
        value.forEach((item, index) => assertSchema(schema.items as JsonSchema, item, `${path}[${index}]`));
      }
      return;
    }
    case "string": {
      if (typeof value !== "string") throw new SchemaError(`${path} must be a string`);
      if (schema.enum && !schema.enum.includes(value)) {
        throw new SchemaError(`${path} must be one of ${schema.enum.join(", ")}`);
      }
      if (schema.minLength !== undefined && value.length < schema.minLength) {
        throw new SchemaError(`${path} must be at least ${schema.minLength} characters`);
      }
      if (schema.maxLength !== undefined && value.length > schema.maxLength) {
        throw new SchemaError(`${path} must be at most ${schema.maxLength} characters`);
      }
      return;
    }
    case "number":
    case "integer": {
      if (typeof value !== "number" || Number.isNaN(value)) {
        throw new SchemaError(`${path} must be a number`);
      }
      if (schema.type === "integer" && !Number.isInteger(value)) {
        throw new SchemaError(`${path} must be an integer`);
      }
      if (schema.minimum !== undefined && value < schema.minimum) {
        throw new SchemaError(`${path} must be >= ${schema.minimum}`);
      }
      if (schema.maximum !== undefined && value > schema.maximum) {
        throw new SchemaError(`${path} must be <= ${schema.maximum}`);
      }
      return;
    }
    case "boolean": {
      if (typeof value !== "boolean") throw new SchemaError(`${path} must be a boolean`);
      return;
    }
    default:
      throw new SchemaError(`Unsupported schema type`);
  }
}

const text = (description: string, minLength: number, maxLength: number): JsonSchema => ({
  type: "string",
  description,
  minLength,
  maxLength,
});

const stringList = (description: string, minItems: number): JsonSchema => ({
  type: "array",
  description,
  minItems,
  items: { type: "string", minLength: 8, maxLength: 240 },
});

export const SCHEMA_NAMES = {
  research: "research_brief",
  outreach: "outreach_email",
  classification: "reply_classification",
  draft: "reply_draft",
  booking: "booking_reply",
} as const;

export const researchBriefSchema: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: [
    "company_summary",
    "prospect_role",
    "likely_priorities",
    "personalization_hooks",
    "risks",
    "recommended_angle",
    "confidence",
  ],
  properties: {
    company_summary: text("Two sentences on the company, using only dossier facts.", 60, 500),
    prospect_role: text("What this person appears to own.", 12, 240),
    likely_priorities: stringList("Priorities a first email can honestly name.", 1),
    personalization_hooks: stringList("Specific dossier details, not generic praise.", 2),
    risks: stringList("Ways this note could miss.", 1),
    recommended_angle: text("One or two sentences on the angle for the first email.", 40, 400),
    confidence: {
      type: "number",
      minimum: 0,
      maximum: 1,
      description: "How well the dossier supports the brief. Below 0.6 means the dossier is thin.",
    },
  },
};

export const outreachEmailSchema: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["subject", "body", "personalization_used", "call_to_action"],
  properties: {
    subject: text("Subject line. No Re: prefix.", 8, 90),
    body: text("Plain-text email body, including the sign-off.", 80, 1600),
    personalization_used: stringList("Hooks from the brief that appear in the email.", 1),
    call_to_action: text("The single ask, with no proposed times.", 8, 160),
  },
};

export const classificationSchema: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["label", "confidence", "rationale", "signals", "suggested_next_action"],
  properties: {
    label: {
      type: "string",
      enum: [
        "interested",
        "question",
        "objection",
        "not_now",
        "unsubscribe",
        "out_of_office",
        "wrong_person",
      ],
      description: "Exactly one reply class.",
    },
    confidence: { type: "number", minimum: 0, maximum: 1 },
    rationale: text("Why this label won, in one or two sentences.", 20, 400),
    signals: stringList("Phrases or facts from the reply that decided the label.", 1),
    suggested_next_action: {
      type: "string",
      enum: [
        "book_call",
        "answer_question",
        "handle_objection",
        "nurture",
        "suppress",
        "wait",
        "reroute",
      ],
    },
  },
};

export const replyDraftSchema: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["subject", "body", "tone", "includes_booking_ask", "suppress_further_email"],
  properties: {
    subject: text("Reply subject, usually Re: plus the original subject.", 8, 120),
    body: text("Plain-text reply, including the sign-off.", 40, 1600),
    tone: text("One word or a short phrase for the tone.", 3, 40),
    includes_booking_ask: {
      type: "boolean",
      description: "True only if the reply proposes or requests a meeting time. The Closer owns booking.",
    },
    suppress_further_email: {
      type: "boolean",
      description: "True when this person should not be emailed again.",
    },
  },
};

export const bookingReplySchema: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["slot_id", "starts_at", "timezone_label", "subject", "body"],
  properties: {
    slot_id: text("The slot_id returned by hold_slot. Copy it exactly.", 4, 80),
    starts_at: text("The starts_at returned by hold_slot. Copy it exactly.", 16, 40),
    timezone_label: text("The label returned by hold_slot. Copy it exactly.", 8, 80),
    subject: text("Reply subject.", 8, 120),
    body: text("Confirmation email. Name the held time. Do not pitch.", 40, 1200),
  },
};

export const readDossierParameters: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["prospect_id"],
  properties: {
    prospect_id: text("Id of the prospect whose dossier you need.", 2, 80),
  },
};

export const listSlotsParameters: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["timezone"],
  properties: {
    timezone: text("IANA timezone. The demo calendar is America/New_York.", 3, 64),
  },
};

export const holdSlotParameters: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["slot_id", "prospect_id"],
  properties: {
    slot_id: text("Id from list_open_slots.", 4, 80),
    prospect_id: text("Prospect the hold is for.", 2, 80),
  },
};

function asRecord(value: unknown, schema: JsonSchema): Record<string, unknown> {
  assertSchema(schema, value);
  return value as Record<string, unknown>;
}

export function parseResearchBrief(value: unknown) {
  const v = asRecord(value, researchBriefSchema);
  return {
    companySummary: v.company_summary as string,
    prospectRole: v.prospect_role as string,
    likelyPriorities: v.likely_priorities as string[],
    personalizationHooks: v.personalization_hooks as string[],
    risks: v.risks as string[],
    recommendedAngle: v.recommended_angle as string,
    confidence: v.confidence as number,
  };
}

export function parseOutreachEmail(value: unknown) {
  const v = asRecord(value, outreachEmailSchema);
  return {
    subject: v.subject as string,
    body: v.body as string,
    personalizationUsed: v.personalization_used as string[],
    callToAction: v.call_to_action as string,
  };
}

export function parseClassification(value: unknown) {
  const v = asRecord(value, classificationSchema);
  return {
    label: v.label as ReplyLabel,
    confidence: v.confidence as number,
    rationale: v.rationale as string,
    signals: v.signals as string[],
    suggestedNextAction: v.suggested_next_action as NextAction,
  };
}

export function parseReplyDraft(value: unknown) {
  const v = asRecord(value, replyDraftSchema);
  return {
    subject: v.subject as string,
    body: v.body as string,
    tone: v.tone as string,
    includesBookingAsk: v.includes_booking_ask as boolean,
    suppressFurtherEmail: v.suppress_further_email as boolean,
  };
}

export function parseBookingReply(value: unknown) {
  const v = asRecord(value, bookingReplySchema);
  return {
    slotId: v.slot_id as string,
    startsAt: v.starts_at as string,
    timezoneLabel: v.timezone_label as string,
    subject: v.subject as string,
    body: v.body as string,
  };
}
