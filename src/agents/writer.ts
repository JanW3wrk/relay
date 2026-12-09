import type { GrokClient } from "../grok/client.js";
import { SCHEMA_NAMES, outreachEmailSchema, parseOutreachEmail } from "../schema.js";
import type { OutreachEmail, Prospect, ResearchBrief, Sender } from "../types.js";

export const WRITER_SYSTEM = `You are the Writer on Relay. Write one cold email from a research brief.

Rules:
- 90 to 140 words in the body, plain text, no bullets.
- Open with a specific hook from personalization_hooks. Do not open with a compliment.
- Describe the job: replies come in, and someone has to turn the interested ones into a meeting.
- One ask. Do not propose calendar times. The Closer does that after a positive reply.
- Do not invent metrics, funding, headcount, or mutual connections.
- Sign off with the sender name and Relay on separate lines.
- Use plain punctuation. Do not use an em dash.
- Respond only with JSON matching outreach_email.`;

export async function writeOutreach(
  client: GrokClient,
  prospect: Prospect,
  brief: ResearchBrief,
  sender: Sender,
): Promise<OutreachEmail> {
  const result = await client.run({
    fixtureKey: `write:${prospect.id}`,
    system: WRITER_SYSTEM,
    user: JSON.stringify({
      sender,
      prospect: {
        id: prospect.id,
        name: prospect.name,
        title: prospect.title,
        company: prospect.company,
      },
      research_brief: {
        company_summary: brief.companySummary,
        prospect_role: brief.prospectRole,
        likely_priorities: brief.likelyPriorities,
        personalization_hooks: brief.personalizationHooks,
        risks: brief.risks,
        recommended_angle: brief.recommendedAngle,
        confidence: brief.confidence,
      },
    }),
    responseSchema: { name: SCHEMA_NAMES.outreach, schema: outreachEmailSchema },
  });
  return parseOutreachEmail(result.json);
}
