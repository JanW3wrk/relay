import { buildAutoresponder, type AutoresponderState } from "./autoresponder/engine.js";
import { DEMO_CLOCK } from "./demo/world.js";
import { runFinder } from "./finder/pipeline.js";
import type { FinderRun, SuppressionEntry } from "./finder/types.js";
import { finderScripts } from "./finder/scripts.js";
import { createLiveClient, type GrokClient } from "./grok/client.js";
import { createScriptedClient } from "./grok/scripted.js";
import { FixtureCalendar } from "./adapters/calendar.js";
import { DemoEmailProvider } from "./adapters/email.js";
import { resolveConfig } from "./config.js";
import { INBOUND } from "./demo/world.js";
import { scripts } from "./demo/scripts.js";
import { runPipeline, type Runtime } from "./pipeline.js";
import type { Connection } from "./adapters/connections.js";
import { describeProductConnections } from "./adapters/connections.js";
import { buildAnalytics } from "./enterprise/analytics.js";
import { demoOrg, type AnalyticsReport, type BuyingSignal, type DecisionRecord, type OrgPolicy } from "./enterprise/model.js";
import { DEMO_SIGNALS, signalDecisions } from "./enterprise/signals.js";
import type { PipelineState } from "./types.js";

export interface EnterpriseState {
  org: OrgPolicy;
  signals: BuyingSignal[];
  decisions: DecisionRecord[];
  analytics: AnalyticsReport;
}

export interface CampaignRecord {
  id: string;
  name: string;
  icp: string;
  leads: number;
}

export interface ImportedLead {
  id: string;
  source: string;
  name: string;
  domain: string;
  email: string;
  note: string;
}

export interface WorkspaceMetrics {
  leadsFound: number;
  contacted: number;
  replies: number;
  positiveReplies: number;
  positiveRate: number;
  callsBooked: number;
}

export interface WorkspaceState {
  product: "Relay";
  generatedAt: string;
  mode: "demo" | "live";
  model: string;
  api: string;
  notice: string;
  metrics: WorkspaceMetrics;
  suppression: SuppressionEntry[];
  outreach: PipelineState;
  finder: FinderRun;
  autoresponder: AutoresponderState;
  readOnly: boolean;
  voiceEnabled: boolean;
  campaigns: CampaignRecord[];
  connections: Connection[];
  imports: ImportedLead[];
  enterprise: EnterpriseState;
}

export function createWorkspaceRuntime(
  env: NodeJS.ProcessEnv = process.env,
  options?: { forceDemo?: boolean },
): Runtime {
  const config = resolveConfig(env);
  const mode = options?.forceDemo ? "demo" : config.mode;
  const client: GrokClient =
    mode === "demo"
      ? createScriptedClient({ ...scripts, ...finderScripts }, config.model)
      : createLiveClient(config);
  return {
    config,
    mode,
    client,
    email: new DemoEmailProvider(INBOUND),
    calendar: new FixtureCalendar(),
  };
}

export async function runWorkspace(runtime: Runtime): Promise<WorkspaceState> {
  const outreach = await runPipeline(runtime);
  const suppression = suppressionList(outreach);
  const finder = await runFinder(runtime.client, { suppression });
  const now = runtime.mode === "demo" ? DEMO_CLOCK : new Date().toISOString();
  const autoresponder = buildAutoresponder(outreach, now);
  autoresponder.audit.push({
    at: now,
    actor: "system",
    message: `Lead finder queued ${finder.qualified.length} companies into the creator-sponsor campaign.`,
  });

  const replies = outreach.summary.repliesClassified;
  const positive = outreach.summary.byLabel.interested;
  return {
    product: "Relay",
    generatedAt: now,
    mode: runtime.mode,
    model: runtime.client.model,
    api: `${runtime.config.baseUrl}/responses`,
    notice: runtime.config.readOnly
      ? "Read-only demo. Fictional sample, no keys, no sends. Safe to open on a public URL."
      : runtime.mode === "demo"
        ? "Fictional sample. No real people, companies, or inboxes. Demo mode replays mocked Grok responses, including web and X search, and does not send email."
        : "Live mode is calling the Grok API, including web search and X search. Sends happen only when a mailbox adapter is configured.",
    metrics: {
      leadsFound: finder.qualified.length,
      contacted: outreach.summary.emailsStaged,
      replies,
      positiveReplies: positive,
      positiveRate: replies === 0 ? 0 : Math.round((positive / replies) * 100),
      callsBooked: outreach.summary.callsBooked,
    },
    suppression,
    outreach,
    finder,
    autoresponder,
    readOnly: runtime.config.readOnly,
    voiceEnabled: runtime.config.voiceEnabled,
    campaigns: [
      { id: "reply-desk", name: "Reply desk", icp: "Teams who already get replies and need them booked.", leads: outreach.leads.length },
      { id: "creator-sponsors", name: "Creator sponsors", icp: finder.icp, leads: finder.qualified.length },
    ],
    enterprise: {
      org: demoOrg(),
      signals: DEMO_SIGNALS,
      decisions: signalDecisions(DEMO_SIGNALS),
      analytics: buildAnalytics(outreach, finder.qualified.length),
    },
    connections: describeProductConnections({
      mode: runtime.mode,
      apiKey: runtime.config.apiKey,
      voiceEnabled: runtime.config.voiceEnabled,
      smtp: runtime.config.smtp,
      imap: runtime.config.imap,
      google: runtime.config.google,
      smartlead: runtime.config.smartlead,
      verifierUrl: runtime.config.verifierUrl,
    }),
    imports: [],
  };
}

export async function runDemoWorkspace(env: NodeJS.ProcessEnv = process.env): Promise<WorkspaceState> {
  return runWorkspace(createWorkspaceRuntime(env, { forceDemo: true }));
}

function suppressionList(outreach: PipelineState): SuppressionEntry[] {
  const rows: SuppressionEntry[] = [
    { domain: "marrowmail.example", reason: "Prior contact. Already on a Relay campaign." },
  ];
  for (const lead of outreach.leads) {
    if (!lead.doNotContact) continue;
    const domain = lead.prospect.email.split("@")[1] ?? "";
    if (!domain || rows.some((row) => row.domain === domain)) continue;
    rows.push({
      domain,
      reason: `Do not contact after the reply was labeled ${(lead.classification?.label ?? "closed").replaceAll("_", " ")}.`,
    });
  }
  return rows;
}
