import { FixtureCalendar, createGoogleCalendarStub } from "./adapters/calendar.js";
import { DemoEmailProvider, createGmailStub, createSmartleadStub } from "./adapters/email.js";
import type { AppConfig } from "./config.js";
import { resolveConfig } from "./config.js";
import { bookCall } from "./agents/closer.js";
import { researchProspect } from "./agents/researcher.js";
import { classifyReply, draftReply } from "./agents/triage.js";
import { writeOutreach } from "./agents/writer.js";
import { DEMO_CLOCK, INBOUND, PROSPECTS, SENDER } from "./demo/world.js";
import { scripts } from "./demo/scripts.js";
import { createLiveClient, type GrokClient } from "./grok/client.js";
import { createScriptedClient } from "./grok/scripted.js";
import type { AdapterStatus, LeadRecord, PipelineState, Prospect, ReplyLabel, Stage } from "./types.js";
import { REPLY_LABELS } from "./types.js";

export interface Runtime {
  config: AppConfig;
  mode: "demo" | "live";
  client: GrokClient;
  email: DemoEmailProvider;
  calendar: FixtureCalendar;
}

export function createRuntime(
  env: NodeJS.ProcessEnv = process.env,
  options?: { forceDemo?: boolean },
): Runtime {
  const config = resolveConfig(env);
  const mode = options?.forceDemo ? "demo" : config.mode;
  const client =
    mode === "demo" ? createScriptedClient(scripts, config.model) : createLiveClient(config);
  return {
    config,
    mode,
    client,
    email: new DemoEmailProvider(INBOUND),
    calendar: new FixtureCalendar(),
  };
}

export async function runPipeline(runtime: Runtime): Promise<PipelineState> {
  const leads: LeadRecord[] = [];
  for (const prospect of PROSPECTS) {
    leads.push(await runLead(runtime, prospect));
  }

  const byLabel = Object.fromEntries(REPLY_LABELS.map((label) => [label, 0])) as Record<ReplyLabel, number>;
  for (const lead of leads) {
    if (!lead.classification) continue;
    const label = lead.classification.label;
    byLabel[label] = (byLabel[label] ?? 0) + 1;
  }

  const mode = runtime.mode;
  return {
    product: "Relay",
    generatedAt: mode === "demo" ? DEMO_CLOCK : new Date().toISOString(),
    mode,
    model: runtime.client.model,
    api: `${runtime.config.baseUrl}/responses`,
    notice:
      mode === "demo"
        ? "Fictional sample. No real people, companies, or inboxes. Demo mode replays mocked Grok responses and does not send email."
        : "Live mode is calling the Grok API. Mail leaves only over SMTP after a person approves and sends it. Calendar holds stay on the built-in calendar.",
    summary: {
      prospects: leads.length,
      emailsStaged: leads.length,
      repliesClassified: leads.filter((lead) => lead.classification).length,
      callsBooked: leads.filter((lead) => lead.booking).length,
      byLabel,
    },
    adapters: adapterStatuses(),
    leads,
  };
}

async function runLead(runtime: Runtime, prospect: Prospect): Promise<LeadRecord> {
  const research = await researchProspect(runtime.client, prospect);
  const outreach = await writeOutreach(runtime.client, prospect, research.brief, SENDER);
  const staged = await runtime.email.stageOutbound({
    prospectId: prospect.id,
    to: prospect.email,
    from: SENDER.email,
    subject: outreach.subject,
    body: outreach.body,
  });

  const inbound =
    (await runtime.email.listInbound()).find((reply) => reply.prospectId === prospect.id) ?? null;

  const base: LeadRecord = {
    prospect,
    research: research.brief,
    researchTools: research.tools,
    outreach,
    stagedEmailId: staged.id,
    inbound,
    classification: null,
    classifyTools: [],
    draft: null,
    booking: null,
    bookingTools: [],
    stage: "awaiting_reply",
    doNotContact: false,
  };

  if (!inbound) return base;

  const triaged = await classifyReply(runtime.client, prospect, inbound);
  base.classification = triaged.classification;
  base.classifyTools = triaged.tools;

  if (triaged.classification.label === "interested") {
    const closed = await bookCall(runtime.client, prospect, inbound, SENDER, runtime.calendar);
    base.booking = closed.booking;
    base.bookingTools = closed.tools;
    base.stage = "booked";
    return base;
  }

  const draft = await draftReply(runtime.client, prospect, inbound, triaged.classification, SENDER);
  base.draft = draft;
  base.stage = stageFor(triaged.classification.label);
  if (draft.suppressFurtherEmail || triaged.classification.label === "unsubscribe") {
    await runtime.email.markDoNotContact(prospect.id, triaged.classification.label);
    base.doNotContact = true;
  }
  return base;
}

function stageFor(label: ReplyLabel): Stage {
  switch (label) {
    case "question":
    case "objection":
      return "reply_ready";
    case "not_now":
      return "nurture";
    case "unsubscribe":
      return "suppressed";
    case "out_of_office":
      return "paused";
    case "wrong_person":
      return "rerouted";
    case "interested":
      return "booked";
  }
}

function adapterStatuses(): AdapterStatus[] {
  const smartlead = createSmartleadStub();
  const gmail = createGmailStub();
  const google = createGoogleCalendarStub();
  return [
    { id: "demo-inbox", label: "Demo inbox", status: "active, stages mail only" },
    { id: smartlead.id, label: smartlead.label, status: "stub, no credentials" },
    { id: gmail.id, label: gmail.label, status: "stub, no credentials" },
    { id: "demo-calendar", label: "Demo calendar", status: "active, in-memory holds" },
    { id: google.id, label: google.label, status: "stub, no credentials" },
  ];
}

export async function runDemoPipeline(env: NodeJS.ProcessEnv = process.env): Promise<PipelineState> {
  return runPipeline(createRuntime(env, { forceDemo: true }));
}
