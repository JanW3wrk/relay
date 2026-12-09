import type { GrokClient } from "../grok/client.js";
import {
  SCHEMA_NAMES,
  classificationSchema,
  parseClassification,
  parseReplyDraft,
  replyDraftSchema,
} from "../schema.js";
import type { Classification, InboundReply, Prospect, ReplyDraft, Sender, ToolTrace } from "../types.js";

export const TRIAGE_SYSTEM = `You are Reply Triage on Relay. Read one inbound email and call classify_reply once. Do not write the reply.

Labels, and the tie breaks in this order:
- unsubscribe: they want to stop email, be removed, or say stop. This wins over every other label.
- out_of_office: an auto reply, or a person saying they are away and when they return.
- wrong_person: they are not the buyer and they say so, often naming someone else.
- interested: they want to talk, see a walkthrough, or book time.
- objection: they push back (vendor, budget, fit) and are not asking to book.
- not_now: timing is wrong, or they name a later window.
- question: they ask how it works, what it costs, or how it integrates, without a clear yes.

suggested_next_action must match the label:
interested -> book_call
question -> answer_question
objection -> handle_objection
not_now -> nurture
unsubscribe -> suppress
out_of_office -> wait
wrong_person -> reroute

Use plain punctuation. Do not use an em dash.`;

export const DRAFT_SYSTEM = `You are Reply Triage on Relay, writing the follow-up after a classification. The Closer books meetings. You do not propose times.

Match the label:
- question: answer the question. includes_booking_ask false.
- objection: acknowledge it and stop pushing. includes_booking_ask false.
- not_now: confirm their timing and do not add a pitch on top. includes_booking_ask false.
- unsubscribe: one short confirmation that they are removed. No pitch. suppress_further_email true. includes_booking_ask false.
- out_of_office: note the return date if they gave one. Do not pitch. includes_booking_ask false. suppress_further_email false.
- wrong_person: thank them, do not invent an email for the person they named, and do not write them again. suppress_further_email true. includes_booking_ask false.

Sign off with the sender name and Relay on separate lines.
Subject should start with "Re: ".
Use plain punctuation. Do not use an em dash.
Respond only with JSON matching reply_draft.`;

export async function classifyReply(
  client: GrokClient,
  prospect: Prospect,
  inbound: InboundReply,
): Promise<{ classification: Classification; tools: ToolTrace[] }> {
  const result = await client.run({
    fixtureKey: `classify:${prospect.id}`,
    system: TRIAGE_SYSTEM,
    user: [
      `Prospect: ${prospect.name}, ${prospect.title} at ${prospect.company}.`,
      `From: ${inbound.from}`,
      `Subject: ${inbound.subject}`,
      "",
      inbound.body,
    ].join("\n"),
    tools: [
      {
        name: "classify_reply",
        description: "Record the single label for this inbound reply.",
        parameters: classificationSchema,
      },
    ],
    forceTool: "classify_reply",
    executeTool: async () => ({ accepted: true }),
  });

  return {
    classification: parseClassification(result.json),
    tools: result.toolRounds.map((round) => ({ name: round.name, arguments: round.arguments })),
  };
}

export async function draftReply(
  client: GrokClient,
  prospect: Prospect,
  inbound: InboundReply,
  classification: Classification,
  sender: Sender,
): Promise<ReplyDraft> {
  const result = await client.run({
    fixtureKey: `draft:${prospect.id}`,
    system: DRAFT_SYSTEM,
    user: JSON.stringify({
      sender,
      prospect: { name: prospect.name, title: prospect.title, company: prospect.company },
      inbound: { subject: inbound.subject, body: inbound.body },
      classification: {
        label: classification.label,
        rationale: classification.rationale,
        suggested_next_action: classification.suggestedNextAction,
      },
    }),
    responseSchema: { name: SCHEMA_NAMES.draft, schema: replyDraftSchema },
  });
  const draft = parseReplyDraft(result.json);
  if (classification.label !== "interested" && draft.includesBookingAsk) {
    throw new Error(`Draft for ${prospect.id} asked to book, but the label was ${classification.label}.`);
  }
  if (classification.label === "unsubscribe" && !draft.suppressFurtherEmail) {
    throw new Error(`Unsubscribe draft for ${prospect.id} did not suppress further email.`);
  }
  return draft;
}
