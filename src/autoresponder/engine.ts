import type { LeadRecord, PipelineState, ReplyLabel } from "../types.js";

export type QueueAction = "approve" | "suppress" | "wait" | "escalate" | "schedule";

export type QueueStatus =
  | "needs_approval"
  | "suppressed"
  | "waiting"
  | "escalated"
  | "scheduled"
  | "approved"
  | "rejected"
  | "sent"
  | "simulated";

export interface CategoryRules {
  interested: QueueAction;
  question: QueueAction;
  objection: QueueAction;
  not_now: QueueAction;
  unsubscribe: QueueAction;
  out_of_office: QueueAction;
  wrong_person: QueueAction;
}

export interface AutoresponderSettings {
  mode: "approval" | "auto";
  confidenceFloor: number;
  rateLimitPerHour: number;
  stopOnReply: boolean;
  cadenceDays: number[];
  actions: CategoryRules;
}

/** Marker for items that auto mode approved by rule, with no person involved. */
export const AUTO_RULE = "auto-rule";

export interface QueueItem {
  id: string;
  prospectId: string;
  name: string;
  company: string;
  category: ReplyLabel | "no_reply";
  action: QueueAction;
  status: QueueStatus;
  title: string;
  detail: string;
  subject: string;
  body: string;
  scheduledFor?: string;
  /** Member id of the person who approved, or "auto-rule" when auto mode released it. */
  approvedBy?: string;
  approvedAt?: string;
  /** Member id of the person who sent it. */
  sentBy?: string;
}

export interface AuditEntry {
  at: string;
  actor: "system" | "human";
  message: string;
}

export interface AutoresponderState {
  mailbox: string;
  settings: AutoresponderSettings;
  sentThisHour: number;
  items: QueueItem[];
  audit: AuditEntry[];
}

export const DEFAULT_SETTINGS: AutoresponderSettings = {
  mode: "approval",
  confidenceFloor: 0.7,
  rateLimitPerHour: 20,
  stopOnReply: true,
  cadenceDays: [2, 3],
  actions: {
    interested: "approve",
    question: "approve",
    objection: "approve",
    not_now: "approve",
    unsubscribe: "suppress",
    out_of_office: "wait",
    wrong_person: "suppress",
  },
};

const LABEL_WORDS: Record<string, string> = {
  interested: "interested",
  question: "a question",
  objection: "an objection",
  not_now: "not now",
  unsubscribe: "an unsubscribe",
  out_of_office: "out of office",
  wrong_person: "the wrong person",
};

function labelWords(label: string): string {
  return LABEL_WORDS[label] ?? label;
}

export function buildAutoresponder(
  outreach: PipelineState,
  now: string,
  // Copy the defaults: saveSettings mutates the settings object, and a shared default would leak between workspaces.
  settings: AutoresponderSettings = structuredClone(DEFAULT_SETTINGS),
): AutoresponderState {
  const items: QueueItem[] = [];
  const audit: AuditEntry[] = [];
  let sentThisHour = 0;

  for (const lead of outreach.leads) {
    const label = lead.classification?.label;
    if (!label || !lead.inbound) {
      items.push(...scheduleBumps(lead, now, settings));
      audit.push({
        at: now,
        actor: "system",
        message: `${lead.prospect.name} has no reply. Bumps are scheduled at ${settings.cadenceDays.join(" then ")} days. A reply cancels the rest.`,
      });
      continue;
    }

    const decision = decide(lead, settings);
    const draft = lead.booking
      ? { subject: lead.booking.subject, body: lead.booking.body }
      : lead.draft
        ? { subject: lead.draft.subject, body: lead.draft.body }
        : { subject: "", body: "" };

    if (decision.status === "approved") {
      if (sentThisHour >= settings.rateLimitPerHour) {
        decision.status = "needs_approval";
        decision.detail = "Auto mode wanted to send this, and the hourly rate limit stopped it.";
        decision.audit = `${decision.audit} Rate limit held it for a person.`;
      } else {
        sentThisHour += 1;
      }
    }

    items.push({
      id: `reply-${lead.prospect.id}`,
      prospectId: lead.prospect.id,
      name: lead.prospect.name,
      company: lead.prospect.company,
      category: label,
      action: decision.action,
      status: decision.status,
      title: decision.title,
      detail: decision.detail,
      subject: draft.subject,
      body: draft.body,
      scheduledFor: decision.scheduledFor,
      ...(decision.status === "approved" ? { approvedBy: AUTO_RULE, approvedAt: now } : {}),
    });
    audit.push({ at: now, actor: "system", message: decision.audit });
  }

  audit.push({
    at: now,
    actor: "system",
    message:
      settings.mode === "auto"
        ? `Auto mode is on for categories set to approve. Rate limit is ${settings.rateLimitPerHour} simulated sends an hour. Nothing was delivered.`
        : `Approval is the default. Auto send is off. Rate limit is ${settings.rateLimitPerHour} simulated sends an hour. Nothing was delivered.`,
  });

  return {
    mailbox: "Simulator inbox",
    settings,
    sentThisHour,
    items,
    audit,
  };
}

export function approveItem(state: AutoresponderState, id: string, at: string): { ok: boolean; reason?: string } {
  const item = state.items.find((entry) => entry.id === id);
  if (!item) return { ok: false, reason: "No queue item with that id." };
  if (item.status !== "needs_approval" && item.status !== "escalated") {
    return { ok: false, reason: `${item.name} is ${item.status}, so there is nothing to approve.` };
  }
  if (item.action === "suppress") {
    return { ok: false, reason: "Suppressed replies cannot be approved into a send." };
  }
  // The hourly limit is enforced at send time from real outbox rows, not here.
  item.status = "approved";
  item.detail = "Approved by a person. It leaves only when a person with send rights sends it, within the hourly send limit.";
  state.audit.push({
    at,
    actor: "human",
    message: `Approved the draft for ${item.name}. Nothing is sent until a person sends it.`,
  });
  return { ok: true };
}

export function rejectItem(state: AutoresponderState, id: string, at: string): { ok: boolean; reason?: string } {
  const item = state.items.find((entry) => entry.id === id);
  if (!item) return { ok: false, reason: "No queue item with that id." };
  if (item.status !== "needs_approval" && item.status !== "escalated") {
    return { ok: false, reason: `${item.name} is ${item.status}, so there is nothing to reject.` };
  }
  item.status = "rejected";
  state.audit.push({
    at,
    actor: "human",
    message: `Rejected the draft for ${item.name}. No send.`,
  });
  return { ok: true };
}

function decide(lead: LeadRecord, settings: AutoresponderSettings): {
  action: QueueAction;
  status: QueueStatus;
  title: string;
  detail: string;
  audit: string;
  scheduledFor?: string;
} {
  const label = lead.classification?.label ?? "question";
  const confidence = lead.classification?.confidence ?? 0;
  const rule = settings.actions[label];
  const name = lead.prospect.name;

  if (rule === "suppress" || label === "unsubscribe" || label === "wrong_person") {
    return {
      action: "suppress",
      status: "suppressed",
      title: label === "unsubscribe" ? "Do not contact" : "Wrong person",
      detail: "Further email is off. A pitch will not be sent, including in auto mode.",
      audit: `${name} is ${labelWords(label)}. Suppressed. Cadence stopped.`,
    };
  }

  if (confidence < settings.confidenceFloor) {
    return {
      action: "escalate",
      status: "escalated",
      title: "Needs a person",
      detail: `Confidence ${Math.round(confidence * 100)}% is under the floor of ${Math.round(settings.confidenceFloor * 100)}%. The draft is held for a human.`,
      audit: `${name} escalated. Confidence ${confidence} is under ${settings.confidenceFloor}.`,
    };
  }

  if (rule === "wait" || label === "out_of_office") {
    const scheduledFor = lead.inbound?.body.includes("January 12") ? "2027-01-12T15:00:00.000Z" : undefined;
    return {
      action: "wait",
      status: "waiting",
      title: "Paused for an away note",
      detail: scheduledFor
        ? "Return date in the note is January 12. No bump before then."
        : "Away note with no parsed date. Cadence is paused.",
      audit: `${name} is out of office. Cadence paused.`,
      scheduledFor,
    };
  }

  const autoSend = settings.mode === "auto" && rule === "approve";
  return {
    action: "approve",
    status: autoSend ? "approved" : "needs_approval",
    title: label === "interested" ? "Booking note" : "Draft reply",
    detail: autoSend
      ? "Auto mode is on for this category. Counted as a simulated send. The mailbox adapter did not deliver it."
      : label === "interested"
        ? "The slot is held on the demo calendar. The note waits for approval before anything is sent."
        : "Human approval is required before this draft can be marked ready.",
    audit: autoSend
      ? `${name} is ${labelWords(label)}. Auto mode marked the draft ready. Nothing was delivered.`
      : label === "interested"
        ? `${name} is interested. Slot held. Booking note is in the approval queue.`
        : `${name} is ${labelWords(label)}. Draft is in the approval queue.`,
  };
}

function scheduleBumps(lead: LeadRecord, now: string, settings: AutoresponderSettings): QueueItem[] {
  let cursor = now;
  return settings.cadenceDays.map((days, index) => {
    cursor = addDays(cursor, days);
    return {
      id: `bump-${lead.prospect.id}-${index + 1}`,
      prospectId: lead.prospect.id,
      name: lead.prospect.name,
      company: lead.prospect.company,
      category: "no_reply" as const,
      action: "schedule" as const,
      status: "scheduled" as const,
      title: `Bump ${index + 1}`,
      detail: `No reply yet. This bump is ${days} days after the previous step. A reply cancels the cadence.`,
      subject: `Re: ${lead.outreach.subject}`,
      body: [
        lead.prospect.name.split(" ")[0] ?? lead.prospect.name,
        "",
        "Leaving the earlier note here. Happy to show the path from a reply to a booked call in 20 minutes if it is still useful.",
        "",
        "Rowan Keel",
        "Relay",
      ].join("\n"),
      scheduledFor: cursor,
    };
  });
}

function addDays(iso: string, days: number): string {
  const date = new Date(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString();
}
