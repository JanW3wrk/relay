import { describe, expect, it } from "vitest";
import { openDatabase } from "../src/db/client.js";
import { migrate } from "../src/db/migrate.js";
import { claimOutbox, enqueueJob } from "../src/db/repo.js";
import { tickJobs } from "../src/worker.js";
import { buildRfc822 } from "../src/ops/mail.js";
import { isBounceMessage, isHardBounceCode } from "../src/ops/bounce.js";
import { canSend, verifyAddress } from "../src/ops/verify.js";
import { parseSmartleadWebhook, pushSmartleadLeads } from "../src/adapters/smartlead.js";
import { googleAccessToken } from "../src/adapters/gmail.js";
import { toPostgres } from "../src/db/client.js";
import { runOfflineEval } from "../src/evals/run.js";
import { startServer } from "../src/server.js";

describe("production ops", () => {
  it("builds a threaded message with an unsubscribe header", () => {
    const raw = buildRfc822({
      from: "rowan.keel@relay.example",
      to: "nia.quell@lumenpantry.example",
      subject: "Re: Weeknight Skillet",
      body: "Hello",
      messageId: "<relay.1@relay.example>",
      inReplyTo: "<inbound.1@example>",
      references: "<inbound.1@example>",
      unsubscribeMailto: "unsub@relay.example",
    });
    expect(raw).toContain("In-Reply-To: <inbound.1@example>");
    expect(raw).toContain("References: <inbound.1@example>");
    expect(raw).toContain("List-Unsubscribe: <mailto:unsub@relay.example>");
    expect(raw).toContain("List-Unsubscribe-Post: List-Unsubscribe=One-Click");
  });

  it("detects bounces and blocks catch-all addresses", async () => {
    expect(isBounceMessage("Undeliverable: hello", "")).toBe(true);
    expect(isHardBounceCode(550)).toBe(true);
    expect(isHardBounceCode(250)).toBe(false);
    const blocked = await verifyAddress("a@lumenpantry.example", {
      resolveMx: async () => [],
      verifier: { id: "test", async verify() { return { catchAll: true, note: "catch-all" }; } },
    });
    expect(canSend(blocked)).toBe(false);
    const ok = await verifyAddress("a@lumenpantry.test", {
      resolveMx: async () => [{ exchange: "mx" }],
      verifier: { id: "test", async verify() { return { catchAll: false, note: "ok" }; } },
    });
    expect(canSend(ok)).toBe(true);
  });

  it("calls Smartlead and Google with the documented request shapes", async () => {
    const fetchImpl = async (url: string, init?: RequestInit) => {
      if (String(url).includes("smartlead")) {
        expect(String(url)).toContain("/campaigns/42/leads");
        const body = JSON.parse(String(init?.body));
        expect(body.lead_list[0].email).toBe("nia.quell@lumenpantry.example");
        return new Response("{}", { status: 200 });
      }
      expect(String(url)).toBe("https://oauth2.googleapis.com/token");
      return new Response(JSON.stringify({ access_token: "token" }), { status: 200 });
    };
    await pushSmartleadLeads({
      apiKey: "test",
      campaignId: "42",
      leads: [{ email: "nia.quell@lumenpantry.example", firstName: "Nia", companyName: "Lumenpantry" }],
      fetchImpl: fetchImpl as typeof fetch,
    });
    const token = await googleAccessToken(
      { clientId: "id", clientSecret: "secret", refreshToken: "refresh" },
      fetchImpl as typeof fetch,
    );
    expect(token).toBe("token");
    expect(() => parseSmartleadWebhook({ from_email: "a@b.example", reply_body: "hi", campaign_id: "42" }, "sek", "no")).toThrow(/secret/);
    const reply = parseSmartleadWebhook(
      { from_email: "a@b.example", reply_body: "hi", subject: "Re", campaign_id: "42" },
      "sek",
      "sek",
    );
    expect(reply.body).toBe("hi");
  });

  it("migrates sqlite, keeps sends idempotent, and retries jobs", async () => {
    const db = await openDatabase(":memory:");
    const ran = await migrate(db);
    expect(ran).toContain("001_init.sql");
    expect(await migrate(db)).toEqual([]);
    const first = await claimOutbox(db, "send:1", {
      campaignId: "reply-desk",
      leadKey: "brack-loom",
      toEmail: "soren.pellam@brackloom.example",
      subject: "Hello",
      body: "Body",
      inReplyTo: "<in@example>",
    });
    const second = await claimOutbox(db, "send:1", {
      campaignId: "reply-desk",
      leadKey: "brack-loom",
      toEmail: "soren.pellam@brackloom.example",
      subject: "Hello",
      body: "Body",
      inReplyTo: null,
    });
    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    expect(second.id).toBe(first.id);
    await enqueueJob(db, { kind: "follow_up", runAt: "2020-01-01T00:00:00.000Z", payload: { itemId: "bump-1" }, idempotencyKey: "follow:bump-1" });
    await enqueueJob(db, { kind: "follow_up", runAt: "2020-01-01T00:00:00.000Z", payload: { itemId: "bump-1" }, idempotencyKey: "follow:bump-1" });
    let attempts = 0;
    const processed = await tickJobs(db, "2026-01-01T00:00:00.000Z", async () => {
      attempts += 1;
      throw new Error("mailbox down");
    });
    expect(processed).toBe(0);
    expect(attempts).toBe(1);
    const pending = await db.get<{ status: string }>("SELECT status FROM jobs WHERE idempotency_key = ?", ["follow:bump-1"]);
    expect(pending?.status).toBe("pending");
    expect(toPostgres("SELECT * FROM jobs WHERE id = ? AND status = ?")).toBe("SELECT * FROM jobs WHERE id = $1 AND status = $2");
    await db.close();
  });

  it("scores the fixture set and blocks writes in read-only mode", async () => {
    const report = await runOfflineEval();
    expect(report.fixtureCorrect).toBe(report.fixtureTotal);
    expect(report.stages.every((stage) => stage.tokens === null)).toBe(true);
    const server = await startServer({
      port: 0,
      forceDemo: true,
      env: { GROK_MODE: "demo", READ_ONLY_DEMO: "1", DATABASE_URL: ":memory:" },
    });
    try {
      const denied = await fetch(`${server.url}/api/queue/reply-mirelight/approve`, { method: "POST" });
      expect(denied.status).toBe(403);
      const csv = await fetch(`${server.url}/api/export/leads.csv`);
      expect(csv.status).toBe(200);
      expect(await csv.text()).toContain("lumenpantry.example");
    } finally {
      await server.close();
    }
  });
});
