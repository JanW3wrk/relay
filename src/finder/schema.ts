import { assertSchema, type JsonSchema } from "../schema.js";

const text = (description: string, min: number, max: number): JsonSchema => ({
  type: "string",
  description,
  minLength: min,
  maxLength: max,
});

export const companyListSchema: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["companies"],
  properties: {
    companies: {
      type: "array",
      minItems: 1,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "domain", "evidence", "source_url"],
        properties: {
          name: text("Company name from the search evidence.", 2, 80),
          domain: text("Domain, with no protocol.", 3, 80),
          evidence: text("The public fact that made this company a candidate. Do not invent metrics.", 20, 400),
          source_url: text("Page or post the fact came from.", 3, 160),
        },
      },
    },
  },
};

export const companyScoreSchema: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["companies"],
  properties: {
    companies: {
      type: "array",
      minItems: 1,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["domain", "score", "fit_summary", "reasons", "disqualifiers"],
        properties: {
          domain: text("Domain from the candidate list.", 3, 80),
          score: { type: "integer", minimum: 0, maximum: 100, description: "ICP fit from 0 to 100." },
          fit_summary: text("One sentence on fit.", 20, 240),
          reasons: {
            type: "array",
            minItems: 1,
            items: text("A concrete reason.", 8, 200),
          },
          disqualifiers: {
            type: "array",
            items: text("A concrete miss. Empty if none.", 8, 200),
          },
        },
      },
    },
  },
};

export const peopleSchema: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["people"],
  properties: {
    people: {
      type: "array",
      minItems: 1,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["domain", "name", "title", "role_fit", "why"],
        properties: {
          domain: text("Company domain.", 3, 80),
          name: text("Person named in the evidence or the company page.", 3, 80),
          title: text("Role.", 2, 80),
          role_fit: { type: "string", enum: ["buyer", "not_buyer"] },
          why: text("Why this person is or is not the buyer.", 20, 240),
        },
      },
    },
  },
};

export const campaignSchema: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["leads"],
  properties: {
    leads: {
      type: "array",
      minItems: 1,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["domain", "subject", "body", "why_fit"],
        properties: {
          domain: text("Qualified company domain.", 3, 80),
          subject: text("First-touch subject. No Re: prefix.", 8, 90),
          body: text("Plain-text email with the sign-off. Do not invent private facts.", 40, 1200),
          why_fit: text("Why this lead entered the campaign.", 40, 300),
        },
      },
    },
  },
};

export interface FoundCompany {
  name: string;
  domain: string;
  evidence: string;
  sourceUrl: string;
}

export interface ScoredCompany {
  domain: string;
  score: number;
  fitSummary: string;
  reasons: string[];
  disqualifiers: string[];
}

export interface FoundPerson {
  domain: string;
  name: string;
  title: string;
  roleFit: "buyer" | "not_buyer";
  why: string;
}

export interface CampaignNote {
  domain: string;
  subject: string;
  body: string;
  whyFit: string;
}

function record(value: unknown, schema: JsonSchema): Record<string, unknown> {
  assertSchema(schema, value);
  return value as Record<string, unknown>;
}

export function parseCompanyList(value: unknown): FoundCompany[] {
  const data = record(value, companyListSchema);
  return (data.companies as Record<string, unknown>[]).map((row) => ({
    name: String(row.name),
    domain: String(row.domain),
    evidence: String(row.evidence),
    sourceUrl: String(row.source_url),
  }));
}

export function parseScores(value: unknown): ScoredCompany[] {
  const data = record(value, companyScoreSchema);
  return (data.companies as Record<string, unknown>[]).map((row) => ({
    domain: String(row.domain),
    score: Number(row.score),
    fitSummary: String(row.fit_summary),
    reasons: row.reasons as string[],
    disqualifiers: row.disqualifiers as string[],
  }));
}

export function parsePeople(value: unknown): FoundPerson[] {
  const data = record(value, peopleSchema);
  return (data.people as Record<string, unknown>[]).map((row) => ({
    domain: String(row.domain),
    name: String(row.name),
    title: String(row.title),
    roleFit: row.role_fit as "buyer" | "not_buyer",
    why: String(row.why),
  }));
}

export function parseCampaign(value: unknown): CampaignNote[] {
  const data = record(value, campaignSchema);
  return (data.leads as Record<string, unknown>[]).map((row) => ({
    domain: String(row.domain),
    subject: String(row.subject),
    body: String(row.body),
    whyFit: String(row.why_fit),
  }));
}
