import { describe, expect, it } from "vitest";
import { approveItem, buildAutoresponder, DEFAULT_SETTINGS } from "../src/autoresponder/engine.js";
import { runDemoPipeline } from "../src/pipeline.js";
import { DEMO_CLOCK } from "../src/demo/world.js";

describe("autoresponder", () => {
  it("holds drafts for approval, suppresses do-not-contact, and schedules bumps", async () => {
    const outreach = await runDemoPipeline({ GROK_MODE: "demo" });
    const auto = buildAutoresponder(outreach, DEMO_CLOCK);
    const byId = Object.fromEntries(auto.items.map((item) => [item.id, item]));

    expect(auto.settings.mode).toBe("approval");
    expect(byId["reply-brack-loom"]?.status).toBe("needs_approval");
    expect(byId["reply-brack-loom"]?.title).toBe("Booking note");
    expect(byId["reply-mirelight"]?.status).toBe("needs_approval");
    expect(byId["reply-lowtide"]?.status).toBe("needs_approval");
    expect(byId["reply-rookglass"]?.status).toBe("escalated");
    expect(byId["reply-tallyfern"]?.status).toBe("suppressed");
    expect(byId["reply-copperwhistle"]?.status).toBe("suppressed");
    expect(byId["reply-inkroom"]?.status).toBe("waiting");
    expect(byId["reply-inkroom"]?.scheduledFor).toBe("2027-01-12T15:00:00.000Z");
    expect(byId["bump-cinderroute-1"]?.status).toBe("scheduled");
    expect(byId["bump-cinderroute-2"]?.scheduledFor?.slice(0, 10)).toBe("2026-12-12");
    expect(auto.audit.some((entry) => entry.message.includes("Suppressed"))).toBe(true);

    const approved = approveItem(auto, "reply-mirelight", DEMO_CLOCK);
    expect(approved.ok).toBe(true);
    expect(byId["reply-mirelight"]?.status).toBe("approved");
    expect(auto.audit.at(-1)?.message).toMatch(/Nothing is sent until a person sends it/);
  });

  it("stops auto send at the rate limit", async () => {
    const outreach = await runDemoPipeline({ GROK_MODE: "demo" });
    const auto = buildAutoresponder(outreach, DEMO_CLOCK, {
      ...DEFAULT_SETTINGS,
      mode: "auto",
      rateLimitPerHour: 0,
    });
    const interested = auto.items.find((item) => item.prospectId === "brack-loom" && item.category === "interested");
    expect(interested?.status).toBe("needs_approval");
    expect(interested?.detail).toMatch(/rate limit/i);
    // The limit is enforced when a person sends, from real outbox rows, so approval itself is not blocked.
    const approved = approveItem(auto, interested?.id ?? "", DEMO_CLOCK);
    expect(approved.ok).toBe(true);
  });
});
