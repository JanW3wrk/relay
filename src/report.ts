import type { WorkspaceState } from "./workspace.js";
import type { LeadRecord, PipelineState } from "./types.js";

const LABEL: Record<string, string> = {
  interested: "interested",
  question: "question",
  objection: "objection",
  not_now: "not now",
  unsubscribe: "unsubscribe",
  out_of_office: "out of office",
  wrong_person: "wrong person",
};

export function formatReport(state: PipelineState): string {
  const rows = state.leads.map((lead) => {
    const name = lead.prospect.name.padEnd(16);
    const company = lead.prospect.company.padEnd(22);
    const raw = lead.classification ? LABEL[lead.classification.label] ?? lead.classification.label : "no reply";
    const label = raw.padEnd(14);
    return `${name}  ${company}  ${label}  ${outcome(lead)}`;
  });

  const booked = state.summary.callsBooked === 1 ? "1 call booked" : `${state.summary.callsBooked} calls booked`;
  return [
    `Relay  ${state.mode} mode  model ${state.model}`,
    state.api,
    "",
    ...rows,
    "",
    `${state.summary.prospects} prospects. ${state.summary.emailsStaged} emails staged. ${state.summary.repliesClassified} replies classified. ${booked}.`,
    state.mode === "demo"
      ? "Responses were replayed from src/demo/scripts.ts. No email was sent."
      : "Live Grok responses. Mail goes out only over SMTP after approval. Calendar holds stayed on the built-in calendar.",
  ].join("\n");
}

export function formatWorkspaceReport(workspace: WorkspaceState): string {
  const finderLines = workspace.finder.qualified.map((lead) => {
    const name = lead.name.padEnd(16);
    const company = lead.company.padEnd(22);
    return `${name}  ${company}  ${String(lead.score).padStart(3)}  queued`;
  });
  const waiting = workspace.autoresponder.items.filter((item) => item.status === "needs_approval").length;
  const suppressed = workspace.autoresponder.items.filter((item) => item.status === "suppressed").length;
  const scheduled = workspace.autoresponder.items.filter((item) => item.status === "scheduled").length;
  return [
    formatReport(workspace.outreach),
    "",
    `Lead finder  ${workspace.finder.sourced} source hits, ${workspace.finder.companies} companies, ${workspace.finder.qualified.length} qualified`,
    ...finderLines,
    "",
    `Autoresponder  ${workspace.autoresponder.settings.mode} mode. ${waiting} waiting for approval. ${suppressed} suppressed. ${scheduled} cadence bumps scheduled.`,
    "No email was delivered. Approval is required unless auto mode is turned on.",
  ].join("\n");
}

function outcome(lead: LeadRecord): string {
  if (lead.booking) return `booked ${lead.booking.label}`;
  switch (lead.stage) {
    case "reply_ready":
      return "draft ready";
    case "nurture":
      return "nurture draft";
    case "suppressed":
      return "suppressed";
    case "paused":
      return "paused until return";
    case "rerouted":
      return "rerouted";
    case "awaiting_reply":
      return "outreach staged";
    case "booked":
      return "booked";
  }
}
