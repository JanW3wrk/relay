import { describe, expect, it } from "vitest";
import { pushHubspot } from "../src/adapters/crm.js";
import { exportAuditCsv, pastRetention, redactPii } from "../src/enterprise/compliance.js";
import { allows } from "../src/enterprise/model.js";
import { DEMO_SIGNALS } from "../src/enterprise/signals.js";
import { oidcAuthorizeUrl, roleFromClaims, roleFromSaml } from "../src/enterprise/sso.js";
import { startServer } from "../src/server.js";
import { runDemoWorkspace } from "../src/workspace.js";

describe("enterprise workspace", () => {
  it("keeps viewers from approving and maps SSO claims", () => {
    expect(allows("viewer", "approve")).toBe(false);
    expect(allows("rep", "approve")).toBe(true);
    expect(roleFromClaims({ roles: ["admin"] })).toBe("admin");
    expect(roleFromClaims({ role: "mystery" })).toBe("viewer");
    expect(roleFromSaml({ role: "owner" })).toBe("owner");
    const url = oidcAuthorizeUrl(
      { issuer: "https://idp.example/realms/vellum", clientId: "relay", clientSecret: "secret" },
      "https://relay.example/oidc/callback",
      "state1",
    );
    expect(url).toContain("https://idp.example/realms/vellum/authorize?");
    expect(url).toContain("client_id=relay");
  });

  it("redacts PII, expires old rows, and cites X search on signals", async () => {
    expect(redactPii("write rowan.keel@vellumrow.example or 415-555-0133")).toBe("write [email] or [phone]");
    expect(pastRetention("2026-01-01T00:00:00.000Z", 90, "2026-12-07T00:00:00.000Z")).toBe(true);
    expect(pastRetention("2026-12-01T00:00:00.000Z", 90, "2026-12-07T00:00:00.000Z")).toBe(false);
    const csv = exportAuditCsv([
      { at: "2026-12-07T00:00:00.000Z", actor: "Grok", action: "queue_outreach", why: "mail a@b.example", grokCallId: "demo:x_search:lumenpantry" },
    ]);
    expect(csv).toContain("[email]");
    expect(csv).not.toContain("a@b.example");
    const state = await runDemoWorkspace({ GROK_MODE: "demo" });
    expect(state.enterprise.signals.filter((signal) => signal.tool === "x_search").length).toBeGreaterThan(0);
    expect(state.enterprise.signals.every((signal) => signal.grokCallId.startsWith("demo:"))).toBe(true);
    expect(state.enterprise.analytics.tokens.every((row) => row.tokens === null)).toBe(true);
    expect(DEMO_SIGNALS.some((signal) => signal.triggersOutreach)).toBe(true);
  });

  it("serves the public API only with the demo placeholder key", async () => {
    const server = await startServer({ port: 0, forceDemo: true, env: { GROK_MODE: "demo", DATABASE_URL: ":memory:" } });
    try {
      const denied = await fetch(`${server.url}/api/v1/signals`);
      expect(denied.status).toBe(401);
      const ok = await fetch(`${server.url}/api/v1/signals`, { headers: { Authorization: "Bearer relay_demo_public" } });
      expect(ok.status).toBe(200);
      const body = await ok.json();
      expect(body.signals[0].tool).toBe("x_search");
      const spec = await fetch(`${server.url}/openapi.yaml`);
      expect(await spec.text()).toContain("/api/v1/signals");
      const viewer = await fetch(`${server.url}/api/queue/reply-mirelight/approve`, {
        method: "POST",
        headers: { "x-relay-actor": "mem_wynn" },
      });
      expect(viewer.status).toBe(409);
      const crm = await pushHubspot("", { email: "a@lumenpantry.example", name: "Nia Quell", company: "Lumenpantry" });
      expect(crm.ok).toBe(false);
    } finally {
      await server.close();
    }
  });
});