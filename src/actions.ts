import { timingSafeEqual, randomBytes, createHash } from "node:crypto";
import { secretsMatch } from "./ops/secret.js";
import type { RelayApp } from "./boot.js";
import { addImport, claimOutbox, insertAudit, markOutbox, saveSession, saveSnapshot, sendsInWindow, hasQueuedOutbox, upsertCampaign } from "./db/repo.js";
import { AUTO_RULE, approveItem, rejectItem } from "./autoresponder/engine.js";
import { messageIdFor } from "./ops/mail.js";
import { sendSmtp } from "./adapters/transport.js";
import { verifyAddress, canSend, createHttpVerifier } from "./ops/verify.js";
import { isBounceMessage } from "./ops/bounce.js";
import { demoCallPrep, synthesizePrep } from "./voice/brief.js";
import { allows, memberById } from "./enterprise/model.js";
import type { QueueItem } from "./autoresponder/engine.js";

export function readOnlyBlock(app: RelayApp): string | null {
  return app.config.readOnly ? "Read-only demo. This public instance does not send, edit, or store secrets." : null;
}

export async function approveQueue(app: RelayApp, id: string, actorId?: string): Promise<{ ok: boolean; reason?: string }> {
  const blocked = readOnlyBlock(app);
  if (blocked) return { ok: false, reason: blocked };
  const member = memberById(app.state.enterprise.org, actorId);
  if (!allows(member.role, "approve")) {
    return { ok: false, reason: `${member.name} is a ${member.role} and cannot approve.` };
  }
  const at = new Date().toISOString();
  const result = approveItem(app.state.autoresponder, id, at);
  if (!result.ok) return result;
  const approved = findItem(app, id);
  if (approved) {
    approved.approvedBy = member.id;
    approved.approvedAt = at;
  }
  app.state.enterprise.decisions.unshift({
    id: `dec_approve_${id}`,
    at,
    actor: member.name,
    role: member.role,
    action: "approve_send",
    why: "A person with approve rights released this draft. Auto mode stays off for this workspace.",
    grokCallId: "demo:classify_reply",
    evidence: ["Human approval after classify_reply."],
  });
  await saveSnapshot(app.db, app.state);
  await insertAudit(app.db, member.name, `Approved ${id}.`, at);
  return { ok: true };
}

export async function rejectQueue(app: RelayApp, id: string, actorId?: string): Promise<{ ok: boolean; reason?: string }> {
  const blocked = readOnlyBlock(app);
  if (blocked) return { ok: false, reason: blocked };
  const member = memberById(app.state.enterprise.org, actorId);
  if (!allows(member.role, "approve")) {
    return { ok: false, reason: `${member.name} is a ${member.role} and cannot reject.` };
  }
  const at = new Date().toISOString();
  const result = rejectItem(app.state.autoresponder, id, at);
  if (!result.ok) return result;
  await saveSnapshot(app.db, app.state);
  await insertAudit(app.db, member.name, `Rejected ${id}.`, at);
  return { ok: true };
}

export async function editQueue(
  app: RelayApp,
  id: string,
  subject: string,
  body: string,
  actorId?: string,
): Promise<{ ok: boolean; reason?: string; conflict?: boolean }> {
  const blocked = readOnlyBlock(app);
  if (blocked) return { ok: false, reason: blocked };
  const member = memberById(app.state.enterprise.org, actorId);
  if (!allows(member.role, "edit")) {
    return { ok: false, reason: `${member.name} is a ${member.role} and cannot edit.` };
  }
  const item = findItem(app, id);
  if (!item) return { ok: false, reason: "No queue item with that id." };
  if (item.status !== "needs_approval" && item.status !== "escalated" && item.status !== "approved") {
    return { ok: false, reason: `${item.name} is ${item.status}, so the draft can no longer be edited.` };
  }
  if (!subject.trim() || !body.trim()) return { ok: false, reason: "Subject and body are required." };
  if (inFlight.has(id) || (await hasQueuedOutbox(app.db, `send:${id}`))) {
    return { ok: false, conflict: true, reason: `${item.name} is being sent right now, so the draft cannot be edited.` };
  }
  const wasApproved = item.status === "approved";
  item.subject = subject.trim();
  item.body = body.trim();
  if (wasApproved) {
    // An edit voids the approval. The approver never saw this text.
    item.status = "needs_approval";
    item.detail = "Edited after approval. A person has to approve the new text before it can be sent.";
    delete item.approvedBy;
    delete item.approvedAt;
  }
  await saveSnapshot(app.db, app.state);
  await insertAudit(app.db, member.name, `Edited the draft for ${item.name}.${wasApproved ? " The approval was reset." : ""}`);
  return { ok: true };
}

export type SendResult = { ok: boolean; reason?: string; status?: string; conflict?: boolean };

const inFlight = new Set<string>();
let limitGate: Promise<unknown> = Promise.resolve();

/** Runs the hourly-limit check and the outbox claim as one step, so parallel sends cannot all pass the check. */
function withLimitGate<T>(work: () => Promise<T>): Promise<T> {
  const run = limitGate.then(work, work);
  limitGate = run.catch(() => undefined);
  return run;
}

export async function sendQueue(app: RelayApp, id: string, actorId?: string): Promise<SendResult> {
  if (inFlight.has(id)) return { ok: false, conflict: true, reason: "A send for this item is already in progress." };
  inFlight.add(id);
  try {
    return await sendQueueOnce(app, id, actorId);
  } finally {
    inFlight.delete(id);
  }
}

async function sendQueueOnce(app: RelayApp, id: string, actorId?: string): Promise<SendResult> {
  const blocked = readOnlyBlock(app);
  if (blocked) return { ok: false, reason: blocked };
  // A missing or unknown actor is a viewer, so an anonymous request cannot send.
  const sender = memberById(app.state.enterprise.org, actorId);
  if (!allows(sender.role, "send")) {
    return { ok: false, reason: `${sender.name} is a ${sender.role} and cannot send.` };
  }
  const item = findItem(app, id);
  if (!item) return { ok: false, reason: "No queue item with that id." };
  if (item.status === "sent" || item.status === "simulated") {
    return { ok: true, status: item.status, reason: "Already recorded. Not sent again." };
  }
  if (item.status === "suppressed" || item.status === "rejected") {
    return { ok: false, reason: "This item cannot be sent." };
  }
  if (item.action === "suppress") return { ok: false, reason: "Suppressed replies are not sent." };

  // Only an approved item can leave. Approval must come from a person whose role
  // can approve, or from an auto-mode rule while the workspace is in auto mode.
  if (item.status !== "approved") {
    return { ok: false, reason: `${item.name} is ${item.status}. Only an approved item can be sent.` };
  }
  const approvalProblem = approvalError(app, item);
  if (approvalProblem) return { ok: false, reason: approvalProblem };

  const lead = app.state.outreach.leads.find((entry) => entry.prospect.id === item.prospectId);
  const to = lead?.prospect.email ?? "";
  if (to && isBounceMessage(item.subject, item.body)) {
    item.status = "suppressed";
    await saveSnapshot(app.db, app.state);
    await insertAudit(app.db, "system", `Bounce markers on ${item.name}. Not sent.`);
    return { ok: false, reason: "Bounce detected. Not sent." };
  }

  const idempotencyKey = `send:${item.id}`;
  const limit = app.state.autoresponder.settings.rateLimitPerHour;
  const gated = await withLimitGate(async () => {
    if (app.config.smtp) {
      const known = await app.db.get<{ status: string }>("SELECT status FROM outbox WHERE idempotency_key = ?", [idempotencyKey]);
      if (known?.status !== "sent") {
        const recent = await sendsInWindow(app.db, new Date(Date.now() - 60 * 60 * 1000).toISOString());
        if (recent >= limit) return { refused: `Hourly send limit reached (${recent} of ${limit}). Try again later.` } as const;
      }
    }
    const row = await claimOutbox(app.db, idempotencyKey, {
      campaignId: "reply-desk",
      leadKey: item.prospectId,
      toEmail: to || "unknown@example",
      subject: item.subject,
      body: item.body,
      inReplyTo: null,
    });
    return { claimed: row } as const;
  });
  if ("refused" in gated) return { ok: false, reason: gated.refused };
  const claimed = gated.claimed;
  if (!claimed.created && !claimed.reclaimed && claimed.status === "queued") {
    return { ok: false, conflict: true, reason: "A send for this item is already in progress." };
  }
  if (!claimed.created && (claimed.status === "sent" || claimed.status === "simulated")) {
    item.status = claimed.status === "sent" ? "sent" : "simulated";
    return { ok: true, status: item.status, reason: "Already recorded. Not sent again." };
  }

  if (!app.config.smtp) {
    item.status = "simulated";
    item.sentBy = sender.id;
    await markOutbox(app.db, claimed.id, "simulated", messageIdFor(item.id), null);
    await saveSnapshot(app.db, app.state);
    await insertAudit(app.db, sender.name, `Simulated send for ${item.name}. No SMTP mailbox is configured.`);
    return { ok: true, status: "simulated" };
  }

  if (to) {
    const verifier = app.config.verifierUrl
      ? createHttpVerifier(app.config.verifierUrl, app.config.verifierKey)
      : undefined;
    const checked = await verifyAddress(to, { verifier });
    if (!canSend(checked)) {
      await markOutbox(app.db, claimed.id, "suppressed", null, checked.note);
      item.status = "suppressed";
      await saveSnapshot(app.db, app.state);
      await insertAudit(app.db, "system", `${to} blocked before send. ${checked.note}`);
      return { ok: false, reason: checked.note };
    }
  }

  try {
    const sent = await sendSmtp(app.config.smtp, {
      from: app.config.smtp.from,
      to,
      // The text stored on the outbox row when it was claimed, so a later edit cannot change what goes out.
      subject: claimed.subject,
      body: claimed.body,
      messageId: messageIdFor(item.id),
      unsubscribeMailto: app.config.unsubscribeMailto || null,
    });
    item.status = "sent";
    item.sentBy = sender.id;
    await markOutbox(app.db, claimed.id, "sent", sent.messageId, null);
    app.state.enterprise.decisions.unshift({
      id: `dec_send_${item.id}`,
      at: new Date().toISOString(),
      actor: sender.name,
      role: sender.role,
      action: "send",
      why: `Sent an item that ${item.approvedBy === AUTO_RULE ? "an auto-mode rule" : "a person"} approved.`,
      grokCallId: "demo:classify_reply",
      evidence: [`Approved by ${item.approvedBy ?? "unknown"}.`],
    });
    await saveSnapshot(app.db, app.state);
    await insertAudit(app.db, sender.name, `Sent ${item.name} via SMTP. Message ${sent.messageId}.`);
    return { ok: true, status: "sent" };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Send failed.";
    await markOutbox(app.db, claimed.id, "failed", null, message);
    await insertAudit(app.db, "system", `Send failed for ${item.name}: ${message}`);
    return { ok: false, reason: message };
  }
}

export const MAX_RATE_LIMIT_PER_HOUR = 100;

export interface SettingsInput {
  icp?: unknown;
  mode?: unknown;
  confidenceFloor?: unknown;
  rateLimitPerHour?: unknown;
}

/** Only these fields are read from the request body. Anything else is ignored. */
export async function saveSettings(app: RelayApp, input: SettingsInput, actorId?: string): Promise<{ ok: boolean; reason?: string; status?: number }> {
  const blocked = readOnlyBlock(app);
  if (blocked) return { ok: false, reason: blocked, status: 403 };
  const member = memberById(app.state.enterprise.org, actorId);
  if (!allows(member.role, "admin")) {
    return { ok: false, reason: `${member.name} is a ${member.role}. Only an owner or admin can change settings.`, status: 403 };
  }
  const next: { icp?: string; mode?: "approval" | "auto"; confidenceFloor?: number; rateLimitPerHour?: number } = {};
  if (input.icp !== undefined) {
    if (typeof input.icp !== "string" || input.icp.trim().length === 0 || input.icp.length > 2000) {
      return { ok: false, reason: "icp must be a non-empty string of at most 2000 characters.", status: 400 };
    }
    next.icp = input.icp.trim();
  }
  if (input.mode !== undefined) {
    if (input.mode !== "approval" && input.mode !== "auto") return { ok: false, reason: 'mode must be "approval" or "auto".', status: 400 };
    next.mode = input.mode;
  }
  if (input.confidenceFloor !== undefined) {
    if (typeof input.confidenceFloor !== "number" || !(input.confidenceFloor >= 0 && input.confidenceFloor <= 1)) {
      return { ok: false, reason: "confidenceFloor must be a number from 0 to 1.", status: 400 };
    }
    next.confidenceFloor = input.confidenceFloor;
  }
  if (input.rateLimitPerHour !== undefined) {
    const value = input.rateLimitPerHour;
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > MAX_RATE_LIMIT_PER_HOUR) {
      return { ok: false, reason: `rateLimitPerHour must be a whole number from 0 to ${MAX_RATE_LIMIT_PER_HOUR}.`, status: 400 };
    }
    next.rateLimitPerHour = value;
  }
  const settings = app.state.autoresponder.settings;
  if (next.icp) app.state.finder.icp = next.icp;
  if (next.mode) settings.mode = next.mode;
  if (next.confidenceFloor !== undefined) settings.confidenceFloor = next.confidenceFloor;
  if (next.rateLimitPerHour !== undefined) settings.rateLimitPerHour = next.rateLimitPerHour;
  const creator = app.state.campaigns.find((campaign) => campaign.id === "creator-sponsors");
  if (creator && next.icp) creator.icp = next.icp;
  await saveSnapshot(app.db, app.state);
  await insertAudit(app.db, member.name, `Saved settings: ${Object.keys(next).join(", ") || "no changes"}.`);
  return { ok: true };
}

export async function createCampaign(app: RelayApp, name: string, icp: string): Promise<{ ok: boolean; reason?: string; id?: string }> {
  const blocked = readOnlyBlock(app);
  if (blocked) return { ok: false, reason: blocked };
  if (!name.trim() || !icp.trim()) return { ok: false, reason: "Name and ICP are required." };
  const id = `campaign_${randomBytes(4).toString("hex")}`;
  const createdAt = new Date().toISOString();
  await upsertCampaign(app.db, { id, name: name.trim(), icp: icp.trim(), status: "active", createdAt });
  app.state.campaigns.push({ id, name: name.trim(), icp: icp.trim(), leads: 0 });
  await saveSnapshot(app.db, app.state);
  await insertAudit(app.db, "human", `Created campaign ${name.trim()}.`);
  return { ok: true, id };
}

export async function importCsv(app: RelayApp, csv: string): Promise<{ ok: boolean; reason?: string; imported: number }> {
  const blocked = readOnlyBlock(app);
  if (blocked) return { ok: false, reason: blocked, imported: 0 };
  const lines = csv.trim().split(/\n/).slice(1);
  let imported = 0;
  for (const line of lines) {
    const [name = "", domain = "", email = "", note = ""] = line.split(",").map((cell) => cell.trim());
    if (!name || !domain || !domain.includes(".")) continue;
    const id = await addImport(app.db, { source: "csv", name, domain, email, note });
    app.state.imports.unshift({ id, source: "csv", name, domain, email, note });
    imported += 1;
  }
  await insertAudit(app.db, "human", `CSV import added ${imported} rows.`);
  return { ok: true, imported };
}

export async function importWebhook(
  app: RelayApp,
  secret: string | undefined,
  body: unknown,
): Promise<{ ok: boolean; reason?: string }> {
  const blocked = readOnlyBlock(app);
  if (blocked) return { ok: false, reason: blocked };
  if (!secretsMatch(app.config.webhookSourceSecret, secret)) {
    return { ok: false, reason: "Webhook secret did not match." };
  }
  if (!body || typeof body !== "object") return { ok: false, reason: "Body must be an object." };
  const record = body as Record<string, unknown>;
  const name = String(record.name ?? "");
  const domain = String(record.domain ?? "");
  if (!name || !domain) return { ok: false, reason: "name and domain are required." };
  const id = await addImport(app.db, {
    source: "webhook",
    name,
    domain,
    email: String(record.email ?? ""),
    note: String(record.note ?? ""),
  });
  app.state.imports.unshift({
    id,
    source: "webhook",
    name,
    domain,
    email: String(record.email ?? ""),
    note: String(record.note ?? ""),
  });
  await insertAudit(app.db, "system", `Webhook source added ${name}.`);
  return { ok: true };
}

export async function voicePrep(app: RelayApp, leadId: string): Promise<{ ok: boolean; reason?: string; prep?: ReturnType<typeof demoCallPrep> }> {
  const lead = app.state.finder.qualified.find((entry) => entry.id === leadId)
    ?? app.state.outreach.leads.find((entry) => entry.prospect.id === leadId);
  if (!lead) return { ok: false, reason: "No lead with that id." };
  const name = "prospect" in lead ? lead.prospect.name : lead.name;
  const company = "prospect" in lead ? lead.prospect.company : lead.company;
  const why = "whyFit" in lead ? lead.whyFit : lead.research.recommendedAngle;
  const prep = demoCallPrep(name, company, why);
  if (!app.config.voiceEnabled || !app.config.apiKey || app.config.readOnly) return { ok: true, prep };
  const spoken = await synthesizePrep(app.config, prep);
  return { ok: true, prep: spoken };
}

export function exportLeadsCsv(app: RelayApp): string {
  const lines = ["name,title,company,email,score,why"];
  for (const lead of app.state.finder.qualified) {
    lines.push([lead.name, lead.title, lead.company, lead.email, String(lead.score), csvCell(lead.whyFit)].join(","));
  }
  return `${lines.join("\n")}\n`;
}

export async function login(app: RelayApp, password: string): Promise<{ ok: boolean; token?: string; reason?: string }> {
  if (!app.config.adminPassword) return { ok: false, reason: "ADMIN_PASSWORD is not set." };
  const left = createHash("sha256").update(password).digest();
  const right = createHash("sha256").update(app.config.adminPassword).digest();
  if (left.length !== right.length || !timingSafeEqual(left, right)) {
    return { ok: false, reason: "Wrong password." };
  }
  const token = randomBytes(24).toString("hex");
  const expires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  await saveSession(app.db, token, expires);
  return { ok: true, token };
}

function approvalError(app: RelayApp, item: QueueItem): string | null {
  if (item.approvedBy === AUTO_RULE) {
    return app.state.autoresponder.settings.mode === "auto" ? null : "Auto mode is off, so a person has to approve this item first.";
  }
  if (!item.approvedBy) return "No recorded approval. A person has to approve this item first.";
  const approver = app.state.enterprise.org.members.find((member) => member.id === item.approvedBy);
  if (!approver || !allows(approver.role, "approve")) return "The recorded approver cannot approve. A person with approve rights has to approve it again.";
  return null;
}

function findItem(app: RelayApp, id: string): QueueItem | undefined {
  return app.state.autoresponder.items.find((item) => item.id === id);
}

function csvCell(value: string): string {
  return `"${value.replaceAll('"', '""')}"`;
}
