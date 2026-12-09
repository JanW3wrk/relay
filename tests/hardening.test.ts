import { describe, expect, it } from "vitest";
import { clientKey, createLoginGuard } from "../src/auth/login-guard.js";
import { resolveConfig } from "../src/config.js";
import { publicRead, startServer } from "../src/server.js";

const memory = { DATABASE_URL: ":memory:", GROK_MODE: "demo" };

async function post(url: string, headers: Record<string, string> = {}, body: unknown = {}) {
  return fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

describe("extra hardening on top of the exposure guard", () => {
  it("locks login for an address after 5 wrong passwords", async () => {
    const guard = createLoginGuard(5, 60_000);
    for (let i = 0; i < 5; i += 1) guard.failure("203.0.113.8", 1_000);
    expect(guard.locked("203.0.113.8", 1_001)).toBe(true);
    expect(guard.locked("203.0.113.8", 61_001)).toBe(false);

    const server = await startServer({ port: 0, forceDemo: true, env: { ...memory, ADMIN_PASSWORD: "correct-horse-battery" } });
    try {
      for (let i = 0; i < 5; i += 1) {
        expect((await post(`${server.url}/api/login`, {}, { password: "nope-nope-nope" })).status).toBe(401);
      }
      const locked = await post(`${server.url}/api/login`, {}, { password: "correct-horse-battery" });
      expect(locked.status).toBe(429);
    } finally {
      await server.close();
    }
  });

  it("adds Secure to the session cookie only when COOKIE_SECURE=1", async () => {
    for (const [flag, expected] of [["1", true], ["0", false]] as const) {
      const server = await startServer({
        port: 0,
        forceDemo: true,
        env: { ...memory, ADMIN_PASSWORD: "correct-horse-battery", COOKIE_SECURE: flag },
      });
      try {
        const response = await post(`${server.url}/api/login`, {}, { password: "correct-horse-battery" });
        const cookie = response.headers.get("set-cookie") ?? "";
        expect(cookie).toContain("HttpOnly");
        expect(cookie).toContain("SameSite=Lax");
        expect(/;\s*Secure/.test(cookie)).toBe(expected);
      } finally {
        await server.close();
      }
    }
  });

  it("rejects webhook writes in read-only demo even with the right secret", async () => {
    const server = await startServer({
      port: 0,
      forceDemo: true,
      env: {
        ...memory,
        READ_ONLY_DEMO: "1",
        WEBHOOK_SOURCE_SECRET: "sek",
        SMARTLEAD_API_KEY: "sl",
        SMARTLEAD_CAMPAIGN_ID: "1",
        SMARTLEAD_WEBHOOK_SECRET: "sl-secret",
      },
    });
    try {
      const source = await post(`${server.url}/api/sources/webhook`, { "x-relay-secret": "sek" }, { name: "X", domain: "x.example" });
      expect(source.status).toBe(403);
      const smartlead = await post(
        `${server.url}/api/webhooks/smartlead`,
        { "x-smartlead-secret": "sl-secret" },
        { from_email: "x@x.example", reply_body: "hi" },
      );
      expect(smartlead.status).toBe(403);
    } finally {
      await server.close();
    }
  });

  it("never accepts the public demo placeholder as the /api/v1 key in live mode", async () => {
    const req = (key: string) => ({ headers: { authorization: `Bearer ${key}` } }) as never;
    const app = (mode: "demo" | "live", relayApiKey: string) =>
      ({
        config: { mode, relayApiKey },
        state: { mode, enterprise: { org: { apiKeyPrefix: "relay_demo_public" } } },
      }) as never;
    expect(publicRead(app("live", "relay_demo_public"), req("relay_demo_public"))).toBe(false);
    expect(publicRead(app("live", ""), req("relay_demo_public"))).toBe(false);
    expect(publicRead(app("live", "workspace-key-123"), req("workspace-key-123"))).toBe(true);
    expect(publicRead(app("live", "workspace-key-123"), req("relay_demo_public"))).toBe(false);
    expect(publicRead(app("demo", ""), req("relay_demo_public"))).toBe(true);

    const demo = await startServer({ port: 0, forceDemo: true, env: memory });
    try {
      expect((await fetch(`${demo.url}/api/v1/signals`, { headers: { Authorization: "Bearer relay_demo_public" } })).status).toBe(200);
    } finally {
      await demo.close();
    }
  });

  it("refuses an approve with no actor header or an unknown actor", async () => {
    const server = await startServer({ port: 0, forceDemo: true, env: memory });
    try {
      const none = await post(`${server.url}/api/queue/reply-mirelight/approve`);
      expect(none.status).toBe(409);
      expect((await none.json()).error).toContain("viewer");
      const unknown = await post(`${server.url}/api/queue/reply-mirelight/approve`, { "x-relay-actor": "mem_nobody" });
      expect(unknown.status).toBe(409);
      const viewer = await post(`${server.url}/api/queue/reply-mirelight/approve`, { "x-relay-actor": "mem_wynn" });
      expect(viewer.status).toBe(409);
      const rep = await post(`${server.url}/api/queue/reply-mirelight/approve`, { "x-relay-actor": "mem_kit" });
      expect(rep.status).toBe(200);
    } finally {
      await server.close();
    }
  });

  it("accepts a valid bearer key on /api/v1 even when ADMIN_PASSWORD is set and there is no cookie", async () => {
    const server = await startServer({
      port: 0,
      forceDemo: true,
      env: { ...memory, ADMIN_PASSWORD: "correct-horse-battery", RELAY_API_KEY: "workspace-key-123" },
    });
    try {
      for (const path of ["/api/v1/signals", "/api/v1/audit"]) {
        expect((await fetch(`${server.url}${path}`, { headers: { Authorization: "Bearer workspace-key-123" } })).status).toBe(200);
        expect((await fetch(`${server.url}${path}`)).status).toBe(401);
        expect((await fetch(`${server.url}${path}`, { headers: { Authorization: "Bearer wrong-key" } })).status).toBe(401);
      }
      // Other /api routes still need the session cookie.
      expect((await fetch(`${server.url}/api/state`)).status).toBe(401);
      expect((await fetch(`${server.url}/api/export/leads.csv`)).status).toBe(401);
    } finally {
      await server.close();
    }
  });

  it("fails closed on /api/v1 when no workspace key is configured, and rejects the demo placeholder", async () => {
    const server = await startServer({
      port: 0,
      forceDemo: true,
      env: { ...memory, ADMIN_PASSWORD: "correct-horse-battery" },
    });
    try {
      // Demo mode still accepts the documented placeholder.
      expect((await fetch(`${server.url}/api/v1/signals`, { headers: { Authorization: "Bearer relay_demo_public" } })).status).toBe(200);
    } finally {
      await server.close();
    }
    const live = (relayApiKey: string) =>
      ({
        config: { mode: "live", relayApiKey },
        state: { mode: "live", enterprise: { org: { apiKeyPrefix: "relay_demo_public" } } },
      }) as never;
    const req = (key: string) => ({ headers: { authorization: `Bearer ${key}` } }) as never;
    expect(publicRead(live(""), req("relay_demo_public"))).toBe(false);
    expect(publicRead(live(""), req(""))).toBe(false);
    expect(publicRead(live("workspace-key-123"), req("workspace-key-123"))).toBe(true);
  });

  it("forgets login failures once the counting window has passed", () => {
    const minute = 60_000;
    const guard = createLoginGuard(5, 15 * minute, 15 * minute);
    for (let i = 0; i < 4; i += 1) guard.failure("a", 0);
    guard.failure("a", 7 * 24 * 60 * minute);
    expect(guard.locked("a", 7 * 24 * 60 * minute + 1)).toBe(false);
    for (let i = 0; i < 4; i += 1) guard.failure("a", 7 * 24 * 60 * minute + 2);
    expect(guard.locked("a", 7 * 24 * 60 * minute + 3)).toBe(true);
  });

  it("uses the proxy client address only when TRUST_PROXY=1", () => {
    const req = {
      socket: { remoteAddress: "10.0.0.1" },
      headers: { "x-forwarded-for": "198.51.100.9, 203.0.113.7" },
    } as never;
    const offFly = { trustProxy: false, onFly: false };
    const proxy = { trustProxy: true, onFly: false };
    const flyProxy = { trustProxy: true, onFly: true };
    expect(clientKey(req, offFly)).toBe("10.0.0.1");
    expect(clientKey(req, proxy)).toBe("203.0.113.7");
    const fly = { socket: { remoteAddress: "10.0.0.1" }, headers: { "fly-client-ip": "203.0.113.8" } } as never;
    expect(clientKey(fly, flyProxy)).toBe("203.0.113.8");
  });

  it("ignores a spoofed Fly-Client-IP off Fly and locks after 5 failures", async () => {
    const spoof = {
      socket: { remoteAddress: "10.0.0.1" },
      headers: { "fly-client-ip": "192.0.2.99", "x-forwarded-for": "203.0.113.7" },
    } as never;
    expect(clientKey(spoof, { trustProxy: true, onFly: false })).toBe("203.0.113.7");

    const server = await startServer({
      port: 0,
      forceDemo: true,
      env: { ...memory, ADMIN_PASSWORD: "correct-horse-battery", TRUST_PROXY: "1" },
    });
    try {
      const statuses: number[] = [];
      for (let i = 0; i < 12; i += 1) {
        const response = await post(
          `${server.url}/api/login`,
          { "fly-client-ip": `192.0.2.${i + 1}`, "x-forwarded-for": "203.0.113.7" },
          { password: "nope-nope-nope" },
        );
        statuses.push(response.status);
      }
      // The 5th wrong password sets the lock, so attempts 1 to 5 are 401 and 6 onward are 429.
      expect(statuses.slice(0, 5)).toEqual([401, 401, 401, 401, 401]);
      expect(statuses.slice(5)).toHaveLength(7);
      expect(statuses.slice(5).every((status) => status === 429)).toBe(true);
    } finally {
      await server.close();
    }
  });

  it("reads FLY_APP_NAME through resolveConfig", () => {
    expect(resolveConfig({ GROK_MODE: "demo" }).onFly).toBe(false);
    expect(resolveConfig({ GROK_MODE: "demo", FLY_APP_NAME: "relay-demo" }).onFly).toBe(true);
  });

  it("uses Fly-Client-IP on Fly (FLY_APP_NAME set)", async () => {
    const fly = {
      socket: { remoteAddress: "10.0.0.1" },
      headers: { "fly-client-ip": "203.0.113.8", "x-forwarded-for": "198.51.100.9" },
    } as never;
    expect(clientKey(fly, { trustProxy: true, onFly: true })).toBe("203.0.113.8");

    const server = await startServer({
      port: 0,
      forceDemo: true,
      env: { ...memory, ADMIN_PASSWORD: "correct-horse-battery", TRUST_PROXY: "1", FLY_APP_NAME: "relay-demo" },
    });
    try {
      // Same Fly-Client-IP, rotating X-Forwarded-For: still one client, so it locks.
      const statuses: number[] = [];
      for (let i = 0; i < 6; i += 1) {
        const response = await post(
          `${server.url}/api/login`,
          { "fly-client-ip": "203.0.113.8", "x-forwarded-for": `192.0.2.${i + 1}` },
          { password: "nope-nope-nope" },
        );
        statuses.push(response.status);
      }
      expect(statuses[5]).toBe(429);
      // A different Fly-Client-IP is a different client.
      const other = await post(
        `${server.url}/api/login`,
        { "fly-client-ip": "203.0.113.50" },
        { password: "correct-horse-battery" },
      );
      expect(other.status).toBe(200);
    } finally {
      await server.close();
    }
  });

  it("still locks when fake X-Forwarded-For prefixes rotate and the real last entry stays", async () => {
    const server = await startServer({
      port: 0,
      forceDemo: true,
      env: { ...memory, ADMIN_PASSWORD: "correct-horse-battery", TRUST_PROXY: "1" },
    });
    try {
      const statuses: number[] = [];
      for (let i = 0; i < 6; i += 1) {
        const response = await post(
          `${server.url}/api/login`,
          { "x-forwarded-for": `192.0.2.${i + 1}, 198.51.100.${i + 20}, 203.0.113.7` },
          { password: "nope-nope-nope" },
        );
        statuses.push(response.status);
      }
      expect(statuses[5]).toBe(429);
    } finally {
      await server.close();
    }
  });

  it("locks only the forwarded client behind a trusted proxy", async () => {
    const server = await startServer({
      port: 0,
      forceDemo: true,
      env: { ...memory, ADMIN_PASSWORD: "correct-horse-battery", TRUST_PROXY: "1" },
    });
    try {
      for (let i = 0; i < 5; i += 1) {
        await post(`${server.url}/api/login`, { "x-forwarded-for": "198.51.100.1" }, { password: "nope-nope-nope" });
      }
      const attacker = await post(`${server.url}/api/login`, { "x-forwarded-for": "198.51.100.1" }, { password: "correct-horse-battery" });
      expect(attacker.status).toBe(429);
      const owner = await post(`${server.url}/api/login`, { "x-forwarded-for": "198.51.100.2" }, { password: "correct-horse-battery" });
      expect(owner.status).toBe(200);
    } finally {
      await server.close();
    }
  });
});
