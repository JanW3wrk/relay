// Relay, built by Jan Woszczak with AI coding agents, including Grok Bot.
import { readFile } from "node:fs/promises";
import { createHash, timingSafeEqual } from "node:crypto";
import { createServer, type Server, type ServerResponse } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  approveQueue,
  createCampaign,
  editQueue,
  exportLeadsCsv,
  importCsv,
  importWebhook,
  login,
  rejectQueue,
  saveSettings,
  sendQueue,
  voicePrep,
} from "./actions.js";
import { clientKey, createLoginGuard } from "./auth/login-guard.js";
import { createApp, type RelayApp } from "./boot.js";
import { exposureError, isLoopbackHost, resolveConfig, type AppConfig } from "./config.js";
import { openDatabase } from "./db/client.js";
import { migrate } from "./db/migrate.js";
import { saveSession, validSession } from "./db/repo.js";
import type { WorkspaceState } from "./workspace.js";

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../web");

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
};

export interface RunningServer {
  url: string;
  state: WorkspaceState;
  close: () => Promise<void>;
}

export async function startServer(options?: {
  port?: number;
  host?: string;
  env?: NodeJS.ProcessEnv;
  forceDemo?: boolean;
}): Promise<RunningServer> {
  const host = options?.host ?? "127.0.0.1";
  const port = options?.port ?? 4173;
  const env = options?.env ?? process.env;
  // Checked before createApp so this refusal never falls into the boot-error
  // fallback below, which would serve with no password.
  let config: AppConfig | null = null;
  try {
    config = resolveConfig(env);
  } catch {
    // Invalid config is reported through the boot-error page as before.
  }
  const exposure = config ? exposureError(config, host) : null;
  if (exposure) throw new Error(exposure);
  let app: RelayApp;
  let bootError: string | null = null;
  try {
    app = await createApp(env, { forceDemo: options?.forceDemo });
  } catch (error) {
    bootError = error instanceof Error ? error.message : "Pipeline failed.";
    app = await fallbackApp(env, host, config, bootError);
  }
  const state = () => app.state;
  const loginGuard = createLoginGuard();

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      if (url.pathname === "/api/health") {
        return sendJson(res, 200, {
          ok: true,
          mode: state().mode,
          model: state().model,
          readOnly: state().readOnly,
          db: app.db.dialect,
        });
      }
      if (url.pathname === "/api/login" && req.method === "POST") {
        const source = clientKey(req, { trustProxy: app.config.trustProxy, onFly: app.config.onFly });
        const now = Date.now();
        if (loginGuard.locked(source, now)) {
          return sendJson(res, 429, { error: "Too many login attempts. Try again later." });
        }
        const body = await readBody(req);
        const parsed = JSON.parse(body || "{}") as { password?: string };
        const result = await login(app, parsed.password ?? "");
        if (!result.ok || !result.token) {
          loginGuard.failure(source, now);
          return sendJson(res, 401, { error: result.reason });
        }
        loginGuard.success(source);
        const secure = app.config.cookieSecure ? "; Secure" : "";
        res.setHeader("Set-Cookie", `relay_session=${result.token}; HttpOnly; Path=/; SameSite=Lax${secure}`);
        return sendJson(res, 200, { ok: true });
      }
      if (await unauthorized(app, req, url.pathname)) {
        return sendJson(res, 401, { error: "Login required." });
      }
      if (url.pathname === "/api/state" && req.method === "GET") {
        return sendJson(res, 200, bootError ? { error: bootError } : state());
      }
      if (url.pathname === "/api/export/leads.csv" && req.method === "GET") {
        res.writeHead(200, { "Content-Type": "text/csv; charset=utf-8" });
        res.end(exportLeadsCsv(app));
        return;
      }
      if (url.pathname === "/api/run" && req.method === "POST") {
        if (state().readOnly) return sendJson(res, 403, { error: "Read-only demo." });
        const next = await createApp(env, { forceDemo: options?.forceDemo });
        if (bootError) {
          // Recovering from a failed boot: the login session lives in the old throwaway
          // database, so carry it over instead of logging the person out mid-click.
          const token = sessionToken(req);
          if (token) await saveSession(next.db, token, new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString());
          await app.db.close();
        }
        app = next;
        bootError = null;
        return sendJson(res, 200, app.state);
      }
      const queueMatch = url.pathname.match(/^\/api\/queue\/([^/]+)\/(approve|reject|send)$/);
      if (queueMatch && req.method === "POST") {
        const id = decodeURIComponent(queueMatch[1] ?? "");
        const action = queueMatch[2];
        const actor = req.headers["x-relay-actor"]?.toString();
        const result =
          action === "approve" ? await approveQueue(app, id, actor) : action === "reject" ? await rejectQueue(app, id, actor) : await sendQueue(app, id, actor);
        if (!result.ok) return sendJson(res, result.reason?.includes("Read-only") ? 403 : 409, { error: result.reason });
        return sendJson(res, 200, state());
      }
      if (url.pathname.match(/^\/api\/queue\/([^/]+)\/edit$/) && req.method === "POST") {
        const id = decodeURIComponent(url.pathname.split("/")[3] ?? "");
        const body = JSON.parse((await readBody(req)) || "{}") as { subject?: string; body?: string };
        const result = await editQueue(app, id, body.subject ?? "", body.body ?? "", req.headers["x-relay-actor"]?.toString());
        if (!result.ok) return sendJson(res, result.conflict ? 409 : result.reason?.includes("Read-only") || result.reason?.includes("cannot edit") ? 403 : 400, { error: result.reason });
        return sendJson(res, 200, state());
      }
      if (url.pathname === "/api/settings" && req.method === "POST") {
        const parsed: unknown = JSON.parse((await readBody(req)) || "{}");
        const body = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
        // Whitelist: only these four fields reach saveSettings.
        const result = await saveSettings(
          app,
          { icp: body.icp, mode: body.mode, confidenceFloor: body.confidenceFloor, rateLimitPerHour: body.rateLimitPerHour },
          req.headers["x-relay-actor"]?.toString(),
        );
        if (!result.ok) return sendJson(res, result.status ?? 403, { error: result.reason });
        return sendJson(res, 200, state());
      }
      if (url.pathname === "/api/campaigns" && req.method === "POST") {
        const body = JSON.parse((await readBody(req)) || "{}") as { name?: string; icp?: string };
        const result = await createCampaign(app, body.name ?? "", body.icp ?? "");
        if (!result.ok) return sendJson(res, result.reason?.includes("Read-only") ? 403 : 400, { error: result.reason });
        return sendJson(res, 200, state());
      }
      if (url.pathname === "/api/sources/csv" && req.method === "POST") {
        const result = await importCsv(app, await readBody(req));
        if (!result.ok) return sendJson(res, 403, { error: result.reason, imported: 0 });
        return sendJson(res, 200, { imported: result.imported, state: state() });
      }
      if (url.pathname === "/api/webhooks/smartlead" && req.method === "POST") {
        if (app.config.readOnly) return sendJson(res, 403, { error: "Read-only demo." });
        const { parseSmartleadWebhook } = await import("./adapters/smartlead.js");
        const { addImport } = await import("./db/repo.js");
        try {
          const reply = parseSmartleadWebhook(
            JSON.parse((await readBody(req)) || "{}"),
            app.config.smartlead?.webhookSecret ?? "",
            req.headers["x-smartlead-secret"]?.toString(),
          );
          await addImport(app.db, {
            source: "smartlead",
            name: reply.from,
            domain: reply.from.split("@")[1] ?? "",
            email: reply.from,
            note: `${reply.subject}\n${reply.body}`,
          });
          return sendJson(res, 200, { ok: true, from: reply.from });
        } catch (error) {
          const message = error instanceof Error ? error.message : "Webhook rejected.";
          return sendJson(res, 401, { error: message });
        }
      }
      if (url.pathname === "/api/sources/webhook" && req.method === "POST") {
        const result = await importWebhook(app, req.headers["x-relay-secret"]?.toString(), JSON.parse((await readBody(req)) || "{}"));
        if (!result.ok) return sendJson(res, result.reason?.includes("Read-only") ? 403 : 401, { error: result.reason });
        return sendJson(res, 200, { ok: true });
      }
      if (url.pathname === "/api/v1/signals" && req.method === "GET") {
        if (!publicRead(app, req)) return sendJson(res, 401, { error: "API key required." });
        return sendJson(res, 200, { signals: state().enterprise.signals });
      }
      if (url.pathname === "/api/v1/audit" && req.method === "GET") {
        if (!publicRead(app, req)) return sendJson(res, 401, { error: "API key required." });
        return sendJson(res, 200, { decisions: state().enterprise.decisions });
      }
      if (url.pathname === "/openapi.yaml" && req.method === "GET") {
        const { readFile } = await import("node:fs/promises");
        const spec = await readFile(path.resolve(webRoot, "../openapi.yaml"), "utf8");
        res.writeHead(200, { "Content-Type": "application/yaml; charset=utf-8" });
        res.end(spec);
        return;
      }
      if (url.pathname === "/api/voice/prep" && req.method === "POST") {
        const body = JSON.parse((await readBody(req)) || "{}") as { leadId?: string };
        const result = await voicePrep(app, body.leadId ?? "");
        if (!result.ok) return sendJson(res, 404, { error: result.reason });
        return sendJson(res, 200, result.prep);
      }
      if (req.method !== "GET" && req.method !== "HEAD") {
        return sendJson(res, 405, { error: "Method not allowed." });
      }
      const signedIn = await hasAccess(app, req);
      await serveStatic(res, url.pathname, state(), bootError, signedIn);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Request failed.";
      if (!res.headersSent) sendJson(res, 500, { error: message });
    }
  });

  await listen(server, port, host);
  const address = server.address();
  const bound = address && typeof address !== "string" ? address.port : port;
  return {
    url: `http://${host}:${bound}`,
    get state() {
      return app.state;
    },
    close: () =>
      new Promise((resolve, reject) => {
        server.close((error) => {
          void app.db.close().finally(() => (error ? reject(error) : resolve()));
        });
      }),
  };
}

function sessionToken(req: import("node:http").IncomingMessage): string | undefined {
  const cookie = req.headers.cookie ?? "";
  return cookie.split(";").map((part) => part.trim()).find((part) => part.startsWith("relay_session="))?.slice("relay_session=".length);
}

/** True when no password is set, or the request carries a valid session cookie. */
async function hasAccess(app: RelayApp, req: import("node:http").IncomingMessage): Promise<boolean> {
  if (!app.config.adminPassword) return true;
  const token = sessionToken(req);
  if (!token) return false;
  return validSession(app.db, token, new Date().toISOString());
}

async function unauthorized(app: RelayApp, req: import("node:http").IncomingMessage, pathname: string): Promise<boolean> {
  if (!app.config.adminPassword) return false;
  if (pathname === "/api/health" || pathname === "/api/login" || pathname === "/api/sources/webhook" || pathname === "/api/webhooks/smartlead") return false;
  if (!pathname.startsWith("/api/")) return false;
  // /api/v1/* uses its own bearer key (publicRead), so the session cookie is not required there.
  if (pathname.startsWith("/api/v1/") && publicRead(app, req)) return false;
  return !(await hasAccess(app, req));
}

/**
 * Builds the app used when boot fails. It keeps the configured ADMIN_PASSWORD and
 * READ_ONLY_DEMO, so a failed boot never opens routes that a good boot protects.
 * When the config itself could not be read, a public bind with no password and no
 * read-only flag is made read-only, which keeps /api/run (paid Grok calls) closed.
 */
async function fallbackApp(env: NodeJS.ProcessEnv, host: string, config: AppConfig | null, bootError: string): Promise<RelayApp> {
  const adminPassword = config?.adminPassword ?? env.ADMIN_PASSWORD?.trim() ?? "";
  let readOnly = config?.readOnly ?? env.READ_ONLY_DEMO === "1";
  if (!adminPassword && !readOnly && !isLoopbackHost(host)) readOnly = true;
  const fallbackConfig = {
    ...(config ?? {}),
    readOnly,
    adminPassword,
    trustProxy: config?.trustProxy ?? env.TRUST_PROXY === "1",
    cookieSecure: config?.cookieSecure ?? env.COOKIE_SECURE === "1",
    onFly: config?.onFly ?? Boolean(env.FLY_APP_NAME?.trim()),
  } as AppConfig;
  const state = emptyWorkspace(bootError);
  state.readOnly = readOnly;
  // A throwaway in-memory database holds login sessions, so the password still works.
  // Without it the stub below makes every login fail, which is also closed.
  let db: RelayApp["db"];
  try {
    db = await openDatabase(":memory:");
    await migrate(db);
  } catch {
    db = {
      dialect: "sqlite",
      async exec() {},
      async all() {
        return [];
      },
      async get() {
        return undefined;
      },
      async run() {
        throw new Error("Database unavailable.");
      },
      async close() {},
    };
  }
  return { config: fallbackConfig, db, state };
}

const DEMO_API_KEY = "relay_demo_public";

function constantTimeEqual(left: string, right: string): boolean {
  const a = createHash("sha256").update(left).digest();
  const b = createHash("sha256").update(right).digest();
  return timingSafeEqual(a, b);
}

export function publicRead(app: RelayApp, req: import("node:http").IncomingMessage): boolean {
  const header = req.headers.authorization ?? "";
  if (!header.startsWith("Bearer ")) return false;
  const presented = header.slice("Bearer ".length).trim();
  if (!presented) return false;
  const placeholder = app.state.enterprise?.org.apiKeyPrefix || DEMO_API_KEY;
  const isPlaceholder = presented === DEMO_API_KEY || presented === placeholder;
  // The placeholder is printed in the docs and the Team page, so it never works outside demo mode.
  if (app.config.mode === "demo" && isPlaceholder) return true;
  const configured = app.config.relayApiKey ?? "";
  // Fail closed: no workspace key configured means /api/v1 is refused.
  if (!configured || configured === DEMO_API_KEY || configured === placeholder) return false;
  return constantTimeEqual(presented, configured);
}

function readBody(req: import("node:http").IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function listen(server: Server, port: number, host: string): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      server.off("error", reject);
      resolve();
    });
  });
}

function emptyWorkspace(message: string): WorkspaceState {
  return {
    product: "Relay",
    generatedAt: new Date().toISOString(),
    mode: "demo",
    model: "grok-4.7",
    api: "https://api.x.ai/v1/responses",
    notice: message,
    metrics: { leadsFound: 0, contacted: 0, replies: 0, positiveReplies: 0, positiveRate: 0, callsBooked: 0 },
    suppression: [],
    outreach: {
      product: "Relay",
      generatedAt: new Date().toISOString(),
      mode: "demo",
      model: "grok-4.7",
      api: "https://api.x.ai/v1/responses",
      notice: message,
      summary: {
        prospects: 0,
        emailsStaged: 0,
        repliesClassified: 0,
        callsBooked: 0,
        byLabel: {
          interested: 0,
          question: 0,
          objection: 0,
          not_now: 0,
          unsubscribe: 0,
          out_of_office: 0,
          wrong_person: 0,
        },
      },
      adapters: [],
      leads: [],
    },
    finder: { icp: "", scoreFloor: 70, sourced: 0, companies: 0, qualified: [], stages: [] },
    autoresponder: {
      mailbox: "Simulator inbox",
      settings: {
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
      },
      sentThisHour: 0,
      items: [],
      audit: [],
    },
    readOnly: false,
    voiceEnabled: false,
    campaigns: [],
    connections: [],
    imports: [],
    enterprise: {
      org: {
        id: "org_vellum_row",
        name: "Vellum Row",
        approval: "human",
        retentionDays: 90,
        dailySendLimit: 40,
        apiKeyPrefix: "relay_demo_public",
        members: [],
      },
      signals: [],
      decisions: [],
      analytics: {
        repliesByIntent: {},
        bookedCallRate: 0,
        medianHoursToFirstResponse: 0,
        byRep: [],
        byCampaign: [],
        tokens: [],
      },
    },
  };
}

async function serveStatic(
  res: ServerResponse,
  pathname: string,
  state: WorkspaceState,
  bootError: string | null,
  signedIn: boolean,
): Promise<void> {
  const requested = (pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "")).replace(/\\/g, "/");
  if (requested.includes("..")) {
    sendJson(res, 403, { error: "Forbidden." });
    return;
  }
  const file = path.resolve(webRoot, requested);
  if (!file.startsWith(`${webRoot}${path.sep}`)) {
    sendJson(res, 403, { error: "Forbidden." });
    return;
  }
  const ext = path.extname(file);
  const type = TYPES[ext];
  if (!type) {
    sendJson(res, 404, { error: "Not found." });
    return;
  }
  let raw: Buffer;
  try {
    raw = await readFile(file);
  } catch {
    sendJson(res, 404, { error: "Not found." });
    return;
  }
  if (file.endsWith(`${path.sep}index.html`)) {
    // Without a session, never embed workspace state or the boot error. The page
    // gets a login prompt and fetches /api/state once the person has signed in.
    const payload = !signedIn ? { login: true } : bootError ? { error: bootError } : { state };
    const json = JSON.stringify(payload).replace(/</g, "\\u003c");
    const body = raw.toString("utf8").replace("__BOOT_JSON__", json);
    res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store" });
    res.end(body);
    return;
  }
  res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store" });
  res.end(raw);
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}
