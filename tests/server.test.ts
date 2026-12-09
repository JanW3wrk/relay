import { describe, expect, it } from "vitest";
import { startServer } from "../src/server.js";

describe("server", () => {
  it("serves the demo pipeline and the page", async () => {
    const server = await startServer({ port: 0, forceDemo: true, env: { GROK_MODE: "demo" } });
    try {
      const state = await fetch(`${server.url}/api/state`).then((response) => response.json());
      expect(state.metrics.callsBooked).toBe(1);
      expect(state.metrics.leadsFound).toBe(3);
      expect(state.outreach.leads[0].prospect.name).toBe("Soren Pellam");

      const page = await fetch(server.url);
      expect(page.status).toBe(200);
      const html = await page.text();
      expect(html).toContain("Soren Pellam");
      expect(html).toContain("read_prospect_dossier");
      expect(html).toContain("Tue Dec 15, 10:00 AM ET");
      expect(html).not.toContain("__BOOT_JSON__");

      const again = await fetch(`${server.url}/api/run`, { method: "POST" }).then((response) => response.json());
      expect(again.outreach.summary.repliesClassified).toBe(7);

      const approved = await fetch(`${server.url}/api/queue/reply-mirelight/approve`, {
        method: "POST",
        headers: { "x-relay-actor": "mem_rowan" },
      });
      expect(approved.status).toBe(200);
      const after = await approved.json();
      const mirelight = after.autoresponder.items.find((item: { id: string }) => item.id === "reply-mirelight");
      expect(mirelight?.status).toBe("approved");

      const missing = await fetch(`${server.url}/missing.html`);
      expect(missing.status).toBe(404);
    } finally {
      await server.close();
    }
  });
});
