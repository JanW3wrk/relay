import type { GrokClient } from "../grok/client.js";
import {
  SCHEMA_NAMES,
  parseResearchBrief,
  readDossierParameters,
  researchBriefSchema,
} from "../schema.js";
import type { Prospect, ResearchBrief, ToolTrace } from "../types.js";

export const RESEARCH_SYSTEM = `You are the Researcher on Relay, an AI SDR. You study one prospect and return a research brief the Writer can use for a first-touch email.

Rules:
- Call read_prospect_dossier exactly once before you write the brief. You do not have the dossier until the tool returns it.
- Use only facts from the dossier. If a number, customer, or relationship is not in the dossier, leave it out.
- personalization_hooks are specific details from the dossier, not generic praise.
- recommended_angle is why a product that turns replies into booked calls would matter to this person.
- confidence is from 0 to 1. Use below 0.6 when the dossier is thin.
- After the tool result, respond only with JSON matching research_brief.
- Use plain punctuation. Do not use an em dash.`;

export async function researchProspect(
  client: GrokClient,
  prospect: Prospect,
): Promise<{ brief: ResearchBrief; tools: ToolTrace[] }> {
  const result = await client.run({
    fixtureKey: `research:${prospect.id}`,
    system: RESEARCH_SYSTEM,
    user: [
      `Research prospect ${prospect.id}.`,
      `Name: ${prospect.name}`,
      `Title: ${prospect.title}`,
      `Company: ${prospect.company}`,
      `Email: ${prospect.email}`,
      "Call read_prospect_dossier with this prospect_id, then return the brief.",
    ].join("\n"),
    tools: [
      {
        name: "read_prospect_dossier",
        description: "Read the local public-style dossier for one prospect. This is the only source you may cite.",
        parameters: readDossierParameters,
      },
    ],
    responseSchema: { name: SCHEMA_NAMES.research, schema: researchBriefSchema },
    executeTool: async (name, args) => {
      if (name !== "read_prospect_dossier") throw new Error(`Researcher does not have tool ${name}.`);
      const requested = args.prospect_id;
      if (requested !== prospect.id) {
        return { error: "Unknown prospect_id", prospect_id: requested };
      }
      return { prospect_id: prospect.id, lines: prospect.dossier };
    },
  });

  const read = result.toolRounds.find((round) => round.name === "read_prospect_dossier");
  const payload = read?.result as { error?: string; lines?: string[] } | undefined;
  if (!read || payload?.error || !payload?.lines?.length) {
    throw new Error(`Researcher could not read the dossier for ${prospect.id}.`);
  }

  return {
    brief: parseResearchBrief(result.json),
    tools: result.toolRounds.map(traceOf),
  };
}

function traceOf(round: { name: string; arguments: Record<string, unknown> }): ToolTrace {
  return { name: round.name, arguments: round.arguments };
}
