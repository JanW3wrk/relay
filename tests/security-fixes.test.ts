import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { promises as dns } from "node:dns";
import { afterEach, describe, expect, it, vi } from "vitest";
import { approveQueue, editQueue, importWebhook, rejectQueue, sendQueue } from "../src/actions.js";
import { createApp } from "../src/boot.js";
import { parseSmartleadWebhook } from "../src/adapters/smartlead.js";
import { claimOutbox, markOutbox, saveSnapshot } from "../src/db/repo.js";
import { secretsMatch } from "../src/ops/secret.js";
import { startServer } from "../src/server.js";

const memory = { DATABASE_URL: ":memory:", GROK_MODE: "demo" };
const PASSWORD = "correct-horse-battery";
const SECRET_MARKER = "Soren Pellam";

async function signIn(url: string): Promise<string> {
  const response = await fetch(`${url}/api/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password: PASSWORD }),
  });
  expect(response.status).toBe(200);
  return (response.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
}

describe("GET / does not leak the workspace without a session", () => {
  it("serves a login shell when a password is set", async () => {
    const server = await startServer({ port: 0, forceDemo: true, env: { ...memory, ADMIN_PASSWORD: PASSWORD } });
    try {
      const anonymous = await (await fetch(server.url)).text();
      expect(anonymous).not.toContain(SECRET_MARKER);
      expect(anonymous).not.toContain("read_prospect_dossier");
      expect(anonymous).not.toContain("example");
      expect(anonymous).not.toContain("__BOOT_JSON__");
      expect(anonymous).toContain('"login":true');
      expect((await fetch(`${server.url}/api/state`)).status).toBe(401);

      const forged = await (await fetch(server.url, { headers: { cookie: "relay_session=not-a-real-token" } })).text();
      expect(forged).not.toContain(SECRET_MARKER);

      const cookie = await signIn(server.url);
      const signedIn = await (await fetch(server.url, { headers: { cookie } })).text();
      expect(signedIn).toContain(SECRET_MARKER);
    } finally {
      await server.close();
    }
  });

  it("still embeds the fictional demo when no password is set", async () => {
    const server = await startServer({ port: 0, forceDemo: true, env: { ...memory, READ_ONLY_DEMO: "1" } });
    try {
      expect(await (await fetch(server.url)).text()).toContain(SECRET_MARKER);
    } finally {
      await server.close();
    }
  });
});

describe("a failed startup keeps the password", () => {
  const brokenBoots: [string, Record<string, string>][] = [
    ["an unreadable config", { ...memory, GROK_MODE: "bogus", ADMIN_PASSWORD: PASSWORD }],
    ["a database that cannot be reached", { GROK_MODE: "demo", DATABASE_URL: "postgres://relay:x@127.0.0.1:1/relay", ADMIN_PASSWORD: PASSWORD }],
  ];

  for (const [name, env] of brokenBoots) {
    it(`requires login after ${name}`, async () => {
      const server = await startServer({ port: 0, env });
      try {
        expect((await fetch(`${server.url}/api/state`)).status).toBe(401);
        const run = await fetch(`${server.url}/api/run`, { method: "POST" });
        expect(run.status).toBe(401);
        const page = await (await fetch(server.url)).text();
        expect(page).toContain('"login":true');
        expect(page).not.toContain("bogus");
        expect(page).not.toContain("127.0.0.1:1");
        expect((await fetch(`${server.url}/api/settings`, { method: "POST", body: "{}" })).status).toBe(401);

        const wrong = await fetch(`${server.url}/api/login`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ password: "nope-nope-nope" }),
        });
        expect(wrong.status).toBe(401);

        const cookie = await signIn(server.url);
        const state = await (await fetch(`${server.url}/api/state`, { headers: { cookie } })).json();
        expect(state.error).toBeTruthy();
      } finally {
        await server.close();
      }
    });
  }

  it("keeps /api/run closed on a public bind with no password and an unreadable config", async () => {
    const server = await startServer({ port: 0, host: "0.0.0.0", env: { ...memory, GROK_MODE: "bogus" } });
    try {
      const url = server.url.replace("0.0.0.0", "127.0.0.1");
      const run = await fetch(`${url}/api/run`, { method: "POST" });
      expect(run.status).toBe(403);
    } finally {
      await server.close();
    }
  });
});

/** A tiny SMTP sink so the real nodemailer client runs end to end without a network. */
function smtpSink(): Promise<{ server: Server; port: number; messages: string[] }> {
  const messages: string[] = [];
  const server = createServer((socket) => {
    let data = "";
    let inData = false;
    socket.write("220 sink ESMTP\r\n");
    socket.on("data", (chunk) => {
      let text = chunk.toString("utf8");
      if (inData) {
        data += text;
        if (data.endsWith("\r\n.\r\n")) {
          messages.push(data);
          data = "";
          inData = false;
          socket.write("250 queued\r\n");
        }
        return;
      }
      for (const line of text.split("\r\n").filter(Boolean)) {
        const verb = line.slice(0, 4).toUpperCase();
        if (verb === "EHLO" || verb === "HELO") socket.write("250 sink\r\n");
        else if (verb === "DATA") {
          inData = true;
          socket.write("354 go\r\n");
        } else if (verb === "QUIT") socket.end("221 bye\r\n");
        else socket.write("250 ok\r\n");
      }
      text = "";
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      resolve({ server, port: typeof address === "object" && address ? address.port : 0, messages });
    });
  });
}

describe("sendQueue only sends approved items", () => {
  const open: Server[] = [];
  afterEach(() => {
    vi.restoreAllMocks();
    for (const server of open.splice(0)) server.close();
  });

  it("refuses an item that nobody approved", async () => {
    const app = await createApp(memory);
    try {
      const refused = await sendQueue(app, "reply-mirelight", "mem_rowan");
      expect(refused.ok).toBe(false);
      expect(refused.reason).toContain("Only an approved item can be sent");
      expect(app.state.autoresponder.items.find((item) => item.id === "reply-mirelight")?.status).toBe("needs_approval");
    } finally {
      await app.db.close();
    }
  });

  it("refuses an anonymous, unknown or viewer sender even after approval", async () => {
    const app = await createApp(memory);
    try {
      expect((await approveQueue(app, "reply-mirelight", "mem_kit")).ok).toBe(true);
      for (const actor of [undefined, "mem_nobody", "mem_wynn"]) {
        const refused = await sendQueue(app, "reply-mirelight", actor);
        expect(refused.ok).toBe(false);
        expect(refused.reason).toContain("cannot send");
      }
    } finally {
      await app.db.close();
    }
  });

  it("refuses an approved status with no recorded approver", async () => {
    const app = await createApp(memory);
    try {
      const item = app.state.autoresponder.items.find((entry) => entry.id === "reply-brack-loom");
      if (!item) throw new Error("fixture missing");
      item.status = "approved";
      const refused = await sendQueue(app, item.id, "mem_rowan");
      expect(refused.ok).toBe(false);
      expect(refused.reason).toContain("No recorded approval");

      item.approvedBy = "mem_wynn";
      const viewerApproval = await sendQueue(app, item.id, "mem_rowan");
      expect(viewerApproval.ok).toBe(false);
      expect(viewerApproval.reason).toContain("cannot approve");
    } finally {
      await app.db.close();
    }
  });

  it("records who approved and who sent once an approved item goes out", async () => {
    const app = await createApp(memory);
    try {
      expect((await approveQueue(app, "reply-mirelight", "mem_kit")).ok).toBe(true);
      const sent = await sendQueue(app, "reply-mirelight", "mem_sable");
      expect(sent).toMatchObject({ ok: true, status: "simulated" });
      const item = app.state.autoresponder.items.find((entry) => entry.id === "reply-mirelight");
      expect(item?.approvedBy).toBe("mem_kit");
      expect(item?.sentBy).toBe("mem_sable");
    } finally {
      await app.db.close();
    }
  });

  it("refuses an unapproved send over HTTP", async () => {
    const server = await startServer({ port: 0, forceDemo: true, env: memory });
    try {
      const noActor = await fetch(`${server.url}/api/queue/reply-lowtide/send`, { method: "POST" });
      expect(noActor.status).toBe(409);
      const unapproved = await fetch(`${server.url}/api/queue/reply-lowtide/send`, {
        method: "POST",
        headers: { "x-relay-actor": "mem_rowan" },
      });
      expect(unapproved.status).toBe(409);
      expect((await unapproved.json()).error).toContain("Only an approved item can be sent");
    } finally {
      await server.close();
    }
  });

  it("sends through real SMTP only after approval, and the hourly limit counts sent rows", async () => {
    vi.spyOn(dns, "resolveMx").mockResolvedValue([{ exchange: "mx.sink.test", priority: 10 }]);
    const sink = await smtpSink();
    open.push(sink.server);
    const env = { ...memory, SMTP_HOST: "127.0.0.1", SMTP_PORT: String(sink.port), SMTP_FROM: "relay@sink.test" };
    const app = await createApp(env);
    try {
      for (const lead of app.state.outreach.leads) lead.prospect.email = `${lead.prospect.id}@sink.test`;
      app.state.autoresponder.settings.rateLimitPerHour = 1;

      const before = await sendQueue(app, "reply-mirelight", "mem_rowan");
      expect(before.ok).toBe(false);
      expect(sink.messages).toHaveLength(0);

      expect((await approveQueue(app, "reply-mirelight", "mem_rowan")).ok).toBe(true);
      const first = await sendQueue(app, "reply-mirelight", "mem_rowan");
      expect(first).toMatchObject({ ok: true, status: "sent" });
      expect(sink.messages).toHaveLength(1);

      // The simulator counter is not what the limit reads. Only sent rows count.
      expect((await approveQueue(app, "reply-lowtide", "mem_rowan")).ok).toBe(true);
      const second = await sendQueue(app, "reply-lowtide", "mem_rowan");
      expect(second.ok).toBe(false);
      expect(second.reason).toContain("Hourly send limit reached");
      expect(sink.messages).toHaveLength(1);
    } finally {
      await app.db.close();
    }
  });
});

describe("edit, reject and settings are role checked", () => {
  it("resets an approved draft to needs_approval when it is edited", async () => {
    const app = await createApp(memory);
    try {
      expect((await approveQueue(app, "reply-mirelight", "mem_kit")).ok).toBe(true);
      const edited = await editQueue(app, "reply-mirelight", "Changed subject", "Changed body", "mem_kit");
      expect(edited.ok).toBe(true);
      const item = app.state.autoresponder.items.find((entry) => entry.id === "reply-mirelight");
      expect(item?.status).toBe("needs_approval");
      expect(item?.approvedBy).toBeUndefined();
      expect(item?.approvedAt).toBeUndefined();
      const refused = await sendQueue(app, "reply-mirelight", "mem_kit");
      expect(refused.ok).toBe(false);
      expect(refused.reason).toContain("Only an approved item can be sent");
    } finally {
      await app.db.close();
    }
  });

  it("refuses edits from a viewer or an anonymous actor and from sent items", async () => {
    const app = await createApp(memory);
    try {
      for (const actor of [undefined, "mem_wynn"]) {
        const refused = await editQueue(app, "reply-mirelight", "S", "B", actor);
        expect(refused.ok).toBe(false);
        expect(refused.reason).toContain("cannot edit");
      }
      expect((await approveQueue(app, "reply-mirelight", "mem_kit")).ok).toBe(true);
      expect((await sendQueue(app, "reply-mirelight", "mem_kit")).status).toBe("simulated");
      expect((await editQueue(app, "reply-mirelight", "S", "B", "mem_kit")).ok).toBe(false);
    } finally {
      await app.db.close();
    }
  });

  it("refuses rejects from a viewer or an anonymous actor", async () => {
    const app = await createApp(memory);
    try {
      for (const actor of [undefined, "mem_nobody", "mem_wynn"]) {
        const refused = await rejectQueue(app, "reply-lowtide", actor);
        expect(refused.ok).toBe(false);
        expect(refused.reason).toContain("cannot reject");
      }
      expect(app.state.autoresponder.items.find((entry) => entry.id === "reply-lowtide")?.status).toBe("needs_approval");
      expect((await rejectQueue(app, "reply-lowtide", "mem_kit")).ok).toBe(true);
    } finally {
      await app.db.close();
    }
  });

  it("requires an owner or admin for /api/settings, whitelists fields and caps the rate limit", async () => {
    const server = await startServer({ port: 0, forceDemo: true, env: memory });
    const post = (body: unknown, actor?: string) =>
      fetch(`${server.url}/api/settings`, {
        method: "POST",
        headers: { "content-type": "application/json", ...(actor ? { "x-relay-actor": actor } : {}) },
        body: JSON.stringify(body),
      });
    try {
      const before = structuredClone(server.state.autoresponder.settings);
      expect((await post({ mode: "auto", rateLimitPerHour: 5 })).status).toBe(403);
      expect((await post({ mode: "auto" }, "mem_wynn")).status).toBe(403);
      expect((await post({ mode: "auto" }, "mem_kit")).status).toBe(403);
      expect(server.state.autoresponder.settings).toEqual(before);

      expect((await post({ rateLimitPerHour: 999999 }, "mem_rowan")).status).toBe(400);
      expect((await post({ rateLimitPerHour: -1 }, "mem_rowan")).status).toBe(400);
      expect((await post({ rateLimitPerHour: 1.5 }, "mem_rowan")).status).toBe(400);
      expect((await post({ mode: "yolo" }, "mem_rowan")).status).toBe(400);
      expect((await post({ confidenceFloor: 7 }, "mem_rowan")).status).toBe(400);
      expect(server.state.autoresponder.settings).toEqual(before);

      const ok = await post({ mode: "auto", rateLimitPerHour: 100, actions: { interested: "suppress" }, sentThisHour: 0, readOnly: true }, "mem_sable");
      expect(ok.status).toBe(200);
      const after = server.state.autoresponder.settings;
      expect(after.mode).toBe("auto");
      expect(after.rateLimitPerHour).toBe(100);
      expect(after.actions).toEqual(before.actions);
      expect(server.state.readOnly).toBe(false);
    } finally {
      await server.close();
    }
  });

  it("migrates items saved as approved with no approver back to needs_approval", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "relay-migrate-"));
    const env = { GROK_MODE: "demo", DATABASE_URL: `file:${path.join(dir, "relay.sqlite")}` };
    try {
      const first = await createApp(env);
      const legacy = first.state.autoresponder.items.find((entry) => entry.id === "reply-mirelight");
      const recorded = first.state.autoresponder.items.find((entry) => entry.id === "reply-lowtide");
      if (!legacy || !recorded) throw new Error("fixture missing");
      legacy.status = "approved";
      recorded.status = "approved";
      recorded.approvedBy = "mem_kit";
      await saveSnapshot(first.db, first.state);
      await first.db.close();

      const second = await createApp(env);
      const items = second.state.autoresponder.items;
      expect(items.find((entry) => entry.id === "reply-mirelight")?.status).toBe("needs_approval");
      expect(items.find((entry) => entry.id === "reply-lowtide")?.status).toBe("approved");
      expect((await approveQueue(second, "reply-mirelight", "mem_kit")).ok).toBe(true);
      await second.db.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("parallel sends", () => {
  const open: Server[] = [];
  afterEach(() => {
    vi.restoreAllMocks();
    for (const server of open.splice(0)) server.close();
  });

  async function smtpApp(limit: number) {
    vi.spyOn(dns, "resolveMx").mockResolvedValue([{ exchange: "mx.sink.test", priority: 10 }]);
    const sink = await smtpSink();
    open.push(sink.server);
    const app = await createApp({ ...memory, SMTP_HOST: "127.0.0.1", SMTP_PORT: String(sink.port), SMTP_FROM: "relay@sink.test" });
    for (const lead of app.state.outreach.leads) lead.prospect.email = `${lead.prospect.id}@sink.test`;
    app.state.autoresponder.settings.rateLimitPerHour = limit;
    return { app, sink };
  }

  it("lets only one of three parallel sends through when the limit is 1", async () => {
    const { app, sink } = await smtpApp(1);
    try {
      const ids = ["reply-mirelight", "reply-lowtide", "reply-brack-loom"];
      for (const id of ids) expect(await approveQueue(app, id, "mem_rowan")).toMatchObject({ ok: true });
      const results = await Promise.all(ids.map((id) => sendQueue(app, id, "mem_rowan")));
      expect(results.filter((result) => result.ok && result.status === "sent")).toHaveLength(1);
      expect(results.filter((result) => !result.ok && /Hourly send limit/.test(result.reason ?? ""))).toHaveLength(2);
      expect(sink.messages).toHaveLength(1);
    } finally {
      await app.db.close();
    }
  });

  it("returns 409, not 500, for a parallel send of the same item", async () => {
    vi.spyOn(dns, "resolveMx").mockResolvedValue([{ exchange: "mx.sink.test", priority: 10 }]);
    const sink = await smtpSink();
    open.push(sink.server);
    const env = { ...memory, SMTP_HOST: "127.0.0.1", SMTP_PORT: String(sink.port), SMTP_FROM: "relay@sink.test" };
    const server = await startServer({ port: 0, forceDemo: true, env });
    try {
      for (const lead of server.state.outreach.leads) lead.prospect.email = `${lead.prospect.id}@sink.test`;
      const headers = { "x-relay-actor": "mem_rowan" };
      expect((await fetch(`${server.url}/api/queue/reply-mirelight/approve`, { method: "POST", headers })).status).toBe(200);
      const statuses = await Promise.all(
        [1, 2, 3].map(async () => (await fetch(`${server.url}/api/queue/reply-mirelight/send`, { method: "POST", headers })).status),
      );
      expect(statuses).not.toContain(500);
      expect(statuses.filter((status) => status === 200)).toHaveLength(1);
      expect(statuses.filter((status) => status === 409).length).toBeGreaterThanOrEqual(1);
      expect(sink.messages).toHaveLength(1);
    } finally {
      await server.close();
    }
  });

  it("claimOutbox reports the existing row when a parallel claim loses the UNIQUE race", async () => {
    const app = await createApp(memory);
    try {
      const row = { campaignId: "c", leadKey: "l", toEmail: "a@sink.test", subject: "s", body: "b", inReplyTo: null };
      const claims = await Promise.all([1, 2, 3, 4].map(() => claimOutbox(app.db, "send:race", row)));
      expect(claims.filter((claim) => claim.created)).toHaveLength(1);
      expect(new Set(claims.map((claim) => claim.id)).size).toBe(1);
    } finally {
      await app.db.close();
    }
  });
});

describe("the sent text is the claimed text", () => {
  const open: Server[] = [];
  afterEach(() => {
    vi.restoreAllMocks();
    for (const server of open.splice(0)) server.close();
  });

  async function smtpApp(limit = 20) {
    const sink = await smtpSink();
    open.push(sink.server);
    const app = await createApp({ ...memory, SMTP_HOST: "127.0.0.1", SMTP_PORT: String(sink.port), SMTP_FROM: "relay@sink.test" });
    for (const lead of app.state.outreach.leads) lead.prospect.email = `${lead.prospect.id}@sink.test`;
    app.state.autoresponder.settings.rateLimitPerHour = limit;
    return { app, sink };
  }

  it("refuses an edit while a send is in flight and sends the approved text", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let reached = false;
    vi.spyOn(dns, "resolveMx").mockImplementation(async () => {
      reached = true;
      await gate;
      return [{ exchange: "mx.sink.test", priority: 10 }];
    });
    const { app, sink } = await smtpApp();
    try {
      const item = app.state.autoresponder.items.find((entry) => entry.id === "reply-mirelight");
      if (!item) throw new Error("fixture missing");
      const approvedSubject = item.subject;
      expect((await approveQueue(app, item.id, "mem_rowan")).ok).toBe(true);
      const sending = sendQueue(app, item.id, "mem_rowan");
      for (let i = 0; i < 200 && !reached; i += 1) await new Promise((resolve) => setTimeout(resolve, 5));
      expect(reached).toBe(true);

      const edit = await editQueue(app, item.id, "EDITED subject", "EDITED body text", "mem_rowan");
      expect(edit.ok).toBe(false);
      expect(edit.conflict).toBe(true);
      expect(item.subject).toBe(approvedSubject);

      release();
      expect(await sending).toMatchObject({ ok: true, status: "sent" });
      expect(sink.messages).toHaveLength(1);
      expect(sink.messages[0]).toContain(approvedSubject);
      expect(sink.messages[0]).not.toContain("EDITED");
    } finally {
      release();
      await app.db.close();
    }
  });

  it("refuses an edit while an outbox row for the item is queued", async () => {
    const app = await createApp(memory);
    try {
      expect((await approveQueue(app, "reply-lowtide", "mem_rowan")).ok).toBe(true);
      await claimOutbox(app.db, "send:reply-lowtide", { campaignId: "c", leadKey: "l", toEmail: "a@sink.test", subject: "s", body: "b", inReplyTo: null });
      const edit = await editQueue(app, "reply-lowtide", "S2", "B2", "mem_rowan");
      expect(edit).toMatchObject({ ok: false, conflict: true });
      expect(app.state.autoresponder.items.find((entry) => entry.id === "reply-lowtide")?.status).toBe("approved");
    } finally {
      await app.db.close();
    }
  });

  it("returns 409 over HTTP for an edit during a send", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let reached = false;
    vi.spyOn(dns, "resolveMx").mockImplementation(async () => {
      reached = true;
      await gate;
      return [{ exchange: "mx.sink.test", priority: 10 }];
    });
    const sink = await smtpSink();
    open.push(sink.server);
    const server = await startServer({
      port: 0,
      forceDemo: true,
      env: { ...memory, SMTP_HOST: "127.0.0.1", SMTP_PORT: String(sink.port), SMTP_FROM: "relay@sink.test" },
    });
    try {
      for (const lead of server.state.outreach.leads) lead.prospect.email = `${lead.prospect.id}@sink.test`;
      const headers = { "x-relay-actor": "mem_rowan" };
      await fetch(`${server.url}/api/queue/reply-mirelight/approve`, { method: "POST", headers });
      const sending = fetch(`${server.url}/api/queue/reply-mirelight/send`, { method: "POST", headers });
      for (let i = 0; i < 200 && !reached; i += 1) await new Promise((resolve) => setTimeout(resolve, 5));
      const edit = await fetch(`${server.url}/api/queue/reply-mirelight/edit`, {
        method: "POST",
        headers: { ...headers, "content-type": "application/json" },
        body: JSON.stringify({ subject: "EDITED", body: "EDITED" }),
      });
      expect(edit.status).toBe(409);
      release();
      expect((await sending).status).toBe(200);
      expect(sink.messages[0]).not.toContain("EDITED");
    } finally {
      release();
      await server.close();
    }
  });

  it("re-queues a failed outbox row with fresh text and a fresh created_at", async () => {
    const app = await createApp(memory);
    try {
      const base = { campaignId: "c", leadKey: "l", toEmail: "a@sink.test", inReplyTo: null };
      const first = await claimOutbox(app.db, "send:retry", { ...base, subject: "old", body: "old body" });
      await markOutbox(app.db, first.id, "failed", null, "boom");
      await app.db.run("UPDATE outbox SET created_at = ? WHERE id = ?", ["2020-01-01T00:00:00.000Z", first.id]);
      const again = await claimOutbox(app.db, "send:retry", { ...base, subject: "new", body: "new body" });
      expect(again).toMatchObject({ id: first.id, status: "queued", created: false, reclaimed: true, subject: "new", body: "new body" });
      const row = await app.db.get<{ status: string; created_at: string; subject: string; last_error: string | null }>(
        "SELECT status, created_at, subject, last_error FROM outbox WHERE id = ?",
        [first.id],
      );
      expect(row?.status).toBe("queued");
      expect(row?.subject).toBe("new");
      expect(row?.last_error).toBeNull();
      expect(Date.parse(row?.created_at ?? "")).toBeGreaterThan(Date.now() - 60_000);
    } finally {
      await app.db.close();
    }
  });

  it("lets only one of three parallel retries of failed rows through when the limit is 1", async () => {
    vi.spyOn(dns, "resolveMx").mockResolvedValue([{ exchange: "mx.sink.test", priority: 10 }]);
    const { app, sink } = await smtpApp(1);
    try {
      const ids = ["reply-mirelight", "reply-lowtide", "reply-brack-loom"];
      for (const id of ids) {
        expect(await approveQueue(app, id, "mem_rowan")).toMatchObject({ ok: true });
        const item = app.state.autoresponder.items.find((entry) => entry.id === id);
        const failed = await claimOutbox(app.db, `send:${id}`, {
          campaignId: "reply-desk",
          leadKey: item?.prospectId ?? id,
          toEmail: `${item?.prospectId}@sink.test`,
          subject: "stale",
          body: "stale",
          inReplyTo: null,
        });
        await markOutbox(app.db, failed.id, "failed", null, "earlier failure");
      }
      const results = await Promise.all(ids.map((id) => sendQueue(app, id, "mem_rowan")));
      expect(results.filter((result) => result.ok && result.status === "sent")).toHaveLength(1);
      expect(results.filter((result) => !result.ok && /Hourly send limit/.test(result.reason ?? ""))).toHaveLength(2);
      expect(sink.messages).toHaveLength(1);
      expect(sink.messages[0]).not.toContain("stale");
    } finally {
      await app.db.close();
    }
  });
});

describe("secrets are compared in constant time", () => {
  it("matches only the exact secret, whatever the length", () => {
    expect(secretsMatch("s3cret", "s3cret")).toBe(true);
    expect(secretsMatch("s3cret", "s3cre")).toBe(false);
    expect(secretsMatch("s3cret", "s3cret-and-more")).toBe(false);
    expect(secretsMatch("s3cret", "")).toBe(false);
    expect(secretsMatch("s3cret", undefined)).toBe(false);
    expect(secretsMatch("", "")).toBe(false);
    expect(secretsMatch("", undefined)).toBe(false);
  });

  it("applies to the source webhook and the Smartlead webhook", async () => {
    const app = await createApp({ ...memory, WEBHOOK_SOURCE_SECRET: "hook-secret" });
    try {
      const body = { name: "Fictional Co", domain: "fictional.example" };
      expect((await importWebhook(app, "hook-secret", body)).ok).toBe(true);
      expect((await importWebhook(app, "hook-secret-longer", body)).ok).toBe(false);
      expect((await importWebhook(app, "short", body)).ok).toBe(false);
      expect((await importWebhook(app, undefined, body)).ok).toBe(false);
    } finally {
      await app.db.close();
    }
    const reply = { from_email: "a@fictional.example", subject: "Re", reply_body: "yes" };
    expect(parseSmartleadWebhook(reply, "sl-secret", "sl-secret").from).toBe("a@fictional.example");
    expect(() => parseSmartleadWebhook(reply, "sl-secret", "sl-secret-x")).toThrow(/secret did not match/);
    expect(() => parseSmartleadWebhook(reply, "sl-secret", undefined)).toThrow(/secret did not match/);
    expect(() => parseSmartleadWebhook(reply, "", "")).toThrow(/secret did not match/);
  });
});
