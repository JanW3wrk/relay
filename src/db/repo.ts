import { randomBytes } from "node:crypto";
import type { Db } from "./client.js";
import type { WorkspaceState } from "../workspace.js";

export function newId(prefix: string): string {
  return `${prefix}_${randomBytes(8).toString("hex")}`;
}

export async function saveSnapshot(db: Db, state: WorkspaceState): Promise<void> {
  const payload = JSON.stringify(state);
  const now = new Date().toISOString();
  const existing = await db.get<{ id: string }>("SELECT id FROM snapshots WHERE id = ?", ["current"]);
  if (existing) {
    await db.run("UPDATE snapshots SET payload = ?, updated_at = ? WHERE id = ?", [payload, now, "current"]);
  } else {
    await db.run("INSERT INTO snapshots (id, payload, updated_at) VALUES (?, ?, ?)", ["current", payload, now]);
  }
}

export async function loadSnapshot(db: Db): Promise<WorkspaceState | null> {
  const row = await db.get<{ payload: string }>("SELECT payload FROM snapshots WHERE id = ?", ["current"]);
  if (!row) return null;
  return JSON.parse(row.payload) as WorkspaceState;
}

export async function insertAudit(db: Db, actor: string, message: string, at = new Date().toISOString()): Promise<void> {
  await db.run("INSERT INTO audit_log (id, at, actor, message) VALUES (?, ?, ?, ?)", [
    newId("audit"),
    at,
    actor,
    message,
  ]);
}

export async function recordMetric(db: Db, stage: string, name: string, value: number, at = new Date().toISOString()): Promise<void> {
  await db.run("INSERT INTO metrics (id, stage, name, value, at) VALUES (?, ?, ?, ?, ?)", [
    newId("metric"),
    stage,
    name,
    value,
    at,
  ]);
}

export async function upsertCampaign(
  db: Db,
  campaign: { id: string; name: string; icp: string; status: string; createdAt: string },
): Promise<void> {
  const existing = await db.get("SELECT id FROM campaigns WHERE id = ?", [campaign.id]);
  if (existing) {
    await db.run("UPDATE campaigns SET name = ?, icp = ?, status = ? WHERE id = ?", [
      campaign.name,
      campaign.icp,
      campaign.status,
      campaign.id,
    ]);
    return;
  }
  await db.run("INSERT INTO campaigns (id, name, icp, status, created_at) VALUES (?, ?, ?, ?, ?)", [
    campaign.id,
    campaign.name,
    campaign.icp,
    campaign.status,
    campaign.createdAt,
  ]);
}

export async function listCampaigns(db: Db): Promise<{ id: string; name: string; icp: string; status: string; created_at: string }[]> {
  return db.all("SELECT id, name, icp, status, created_at FROM campaigns ORDER BY created_at");
}

export async function enqueueJob(
  db: Db,
  job: { kind: string; runAt: string; payload: unknown; idempotencyKey: string },
): Promise<void> {
  const existing = await db.get("SELECT id FROM jobs WHERE idempotency_key = ?", [job.idempotencyKey]);
  if (existing) return;
  await db.run(
    "INSERT INTO jobs (id, kind, run_at, payload, status, attempts, idempotency_key, last_error) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    [newId("job"), job.kind, job.runAt, JSON.stringify(job.payload), "pending", 0, job.idempotencyKey, null],
  );
}

export async function dueJobs(db: Db, now: string): Promise<{ id: string; kind: string; payload: string; attempts: number; idempotency_key: string }[]> {
  return db.all(
    "SELECT id, kind, payload, attempts, idempotency_key FROM jobs WHERE status = ? AND run_at <= ? ORDER BY run_at LIMIT 20",
    ["pending", now],
  );
}

export async function finishJob(db: Db, id: string, status: "done" | "failed" | "pending", error: string | null, runAt?: string): Promise<void> {
  if (status === "pending" && runAt) {
    await db.run("UPDATE jobs SET status = ?, attempts = attempts + 1, last_error = ?, run_at = ? WHERE id = ?", [
      "pending",
      error,
      runAt,
      id,
    ]);
    return;
  }
  await db.run("UPDATE jobs SET status = ?, attempts = attempts + 1, last_error = ? WHERE id = ?", [status, error, id]);
}

export interface ClaimedOutbox {
  id: string;
  status: string;
  created: boolean;
  /** True when a failed row was put back in the queue for a retry. */
  reclaimed?: boolean;
  /** The text stored on the row. This is what gets sent, never the live item. */
  subject: string;
  body: string;
}

export async function claimOutbox(db: Db, idempotencyKey: string, row: {
  campaignId: string;
  leadKey: string;
  toEmail: string;
  subject: string;
  body: string;
  inReplyTo: string | null;
}): Promise<ClaimedOutbox> {
  const existing = await db.get<{ id: string; status: string; subject: string; body: string }>(
    "SELECT id, status, subject, body FROM outbox WHERE idempotency_key = ?",
    [idempotencyKey],
  );
  if (existing) {
    if (existing.status === "failed") {
      // A retry is a new send. Re-queue it with the current approved text and a fresh
      // created_at, so it counts toward the hourly limit while it is in flight.
      await db.run(
        "UPDATE outbox SET status = ?, subject = ?, body = ?, to_email = ?, created_at = ?, last_error = ? WHERE id = ?",
        ["queued", row.subject, row.body, row.toEmail, new Date().toISOString(), null, existing.id],
      );
      return { id: existing.id, status: "queued", created: false, reclaimed: true, subject: row.subject, body: row.body };
    }
    return { ...existing, created: false };
  }
  const id = newId("out");
  try {
    await db.run(
      `INSERT INTO outbox (id, campaign_id, lead_key, to_email, subject, body, status, idempotency_key, message_id, in_reply_to, attempts, last_error, created_at, sent_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, row.campaignId, row.leadKey, row.toEmail, row.subject, row.body, "queued", idempotencyKey, null, row.inReplyTo, 0, null, new Date().toISOString(), null],
    );
  } catch (error) {
    // A parallel claim of the same key won the UNIQUE race. Report the existing row.
    const winner = await db.get<{ id: string; status: string; subject: string; body: string }>(
      "SELECT id, status, subject, body FROM outbox WHERE idempotency_key = ?",
      [idempotencyKey],
    );
    if (winner) return { ...winner, created: false };
    throw error;
  }
  return { id, status: "queued", created: true, subject: row.subject, body: row.body };
}

/** True when a queued outbox row exists for the key: a send is claimed and not finished. */
export async function hasQueuedOutbox(db: Db, idempotencyKey: string): Promise<boolean> {
  const row = await db.get<{ status: string }>("SELECT status FROM outbox WHERE idempotency_key = ?", [idempotencyKey]);
  return row?.status === "queued";
}

export async function markOutbox(db: Db, id: string, status: string, messageId: string | null, error: string | null): Promise<void> {
  await db.run(
    "UPDATE outbox SET status = ?, message_id = ?, last_error = ?, attempts = attempts + 1, sent_at = ? WHERE id = ?",
    [status, messageId, error, status === "sent" ? new Date().toISOString() : null, id],
  );
}

export async function sentThisHour(db: Db, since: string): Promise<number> {
  const row = await db.get<{ n: number }>(
    "SELECT COUNT(*) AS n FROM outbox WHERE status = ? AND sent_at >= ?",
    ["sent", since],
  );
  return Number(row?.n ?? 0);
}

/** Real sends in the last hour: sent rows, plus claimed rows still in flight. */
export async function sendsInWindow(db: Db, since: string): Promise<number> {
  const row = await db.get<{ n: number }>(
    "SELECT COUNT(*) AS n FROM outbox WHERE (status = ? AND sent_at >= ?) OR (status = ? AND created_at >= ?)",
    ["sent", since, "queued", since],
  );
  return Number(row?.n ?? 0);
}

export async function addImport(db: Db, row: { source: string; name: string; domain: string; email: string; note: string }): Promise<string> {
  const id = newId("import");
  await db.run(
    "INSERT INTO imports (id, source, name, domain, email, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [id, row.source, row.name, row.domain, row.email, row.note, new Date().toISOString()],
  );
  return id;
}

export async function listImports(db: Db): Promise<{ id: string; source: string; name: string; domain: string; email: string | null; note: string }[]> {
  return db.all("SELECT id, source, name, domain, email, note FROM imports ORDER BY created_at DESC LIMIT 100");
}

export async function saveSession(db: Db, token: string, expiresAt: string): Promise<void> {
  await db.run("INSERT INTO sessions (token, created_at, expires_at) VALUES (?, ?, ?)", [
    token,
    new Date().toISOString(),
    expiresAt,
  ]);
}

export async function validSession(db: Db, token: string, now: string): Promise<boolean> {
  const row = await db.get<{ token: string }>("SELECT token FROM sessions WHERE token = ? AND expires_at > ?", [
    token,
    now,
  ]);
  return Boolean(row);
}
