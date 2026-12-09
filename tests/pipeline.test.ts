import { spawnSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { EARLIEST_SLOT } from "../src/adapters/calendar.js";
import { CLOSER_SYSTEM } from "../src/agents/closer.js";
import { RESEARCH_SYSTEM } from "../src/agents/researcher.js";
import { TRIAGE_SYSTEM } from "../src/agents/triage.js";
import { INBOUND, PROSPECTS } from "../src/demo/world.js";
import { runDemoPipeline } from "../src/pipeline.js";
import { formatReport } from "../src/report.js";
import { REPLY_LABELS } from "../src/types.js";

const root = path.resolve(import.meta.dirname, "..");

describe("demo pipeline", () => {
  it("classifies every reply and books the interested prospect", async () => {
    const state = await runDemoPipeline({ GROK_MODE: "demo" });
    const byId = Object.fromEntries(state.leads.map((lead) => [lead.prospect.id, lead]));

    expect(state.mode).toBe("demo");
    expect(state.model).toBe("grok-4.7");
    expect(state.api).toBe("https://api.x.ai/v1/responses");
    expect(state.summary).toMatchObject({
      prospects: 8,
      emailsStaged: 8,
      repliesClassified: 7,
      callsBooked: 1,
    });
    expect(state.summary.byLabel.interested).toBe(1);
    expect(Object.keys(state.summary.byLabel).sort()).toEqual([...REPLY_LABELS].sort());

    const booked = byId["brack-loom"];
    expect(booked?.stage).toBe("booked");
    expect(booked?.booking?.slotId).toBe(EARLIEST_SLOT.id);
    expect(booked?.booking?.label).toBe("Tue Dec 15, 10:00 AM ET");
    expect(booked?.bookingTools.map((tool) => tool.name)).toEqual(["list_open_slots", "hold_slot"]);
    expect(booked?.draft).toBeNull();

    expect(byId.mirelight?.classification?.label).toBe("question");
    expect(byId.mirelight?.draft?.includesBookingAsk).toBe(false);
    expect(byId.mirelight?.booking).toBeNull();
    expect(byId.mirelight?.stage).toBe("reply_ready");

    expect(byId.rookglass?.classification?.label).toBe("objection");
    expect(byId.rookglass?.draft?.body).toMatch(/will not add a tool/i);

    expect(byId.lowtide?.classification?.label).toBe("not_now");
    expect(byId.lowtide?.stage).toBe("nurture");
    expect(byId.lowtide?.draft?.body).toMatch(/March/);

    expect(byId.tallyfern?.classification?.label).toBe("unsubscribe");
    expect(byId.tallyfern?.stage).toBe("suppressed");
    expect(byId.tallyfern?.doNotContact).toBe(true);
    expect(byId.tallyfern?.draft?.includesBookingAsk).toBe(false);
    expect(byId.tallyfern?.draft?.body.toLowerCase()).not.toContain("20 minute");

    expect(byId.inkroom?.classification?.label).toBe("out_of_office");
    expect(byId.inkroom?.stage).toBe("paused");
    expect(byId.inkroom?.draft?.body).toMatch(/January 12/);

    expect(byId.copperwhistle?.classification?.label).toBe("wrong_person");
    expect(byId.copperwhistle?.stage).toBe("rerouted");
    expect(byId.copperwhistle?.doNotContact).toBe(true);
    expect(byId.copperwhistle?.draft?.body).toMatch(/Jules Fenwick/);
    expect(byId.copperwhistle?.draft?.body).toMatch(/will not guess/);

    expect(byId.cinderroute?.inbound).toBeNull();
    expect(byId.cinderroute?.stage).toBe("awaiting_reply");
    expect(byId.cinderroute?.classification).toBeNull();

    for (const lead of state.leads) {
      expect(lead.researchTools.map((tool) => tool.name)).toEqual(["read_prospect_dossier"]);
      expect(lead.stagedEmailId).toBe(`staged-${lead.prospect.id}`);
      expect(lead.prospect.email.endsWith(".example")).toBe(true);
      expect(JSON.stringify(lead)).not.toContain("\u2014");
    }

    expect(PROSPECTS).toHaveLength(8);
    expect(INBOUND).toHaveLength(7);
    expect(RESEARCH_SYSTEM).toContain("read_prospect_dossier");
    expect(TRIAGE_SYSTEM).toContain("unsubscribe");
    expect(CLOSER_SYSTEM).toContain("hold_slot");

    const report = formatReport(state);
    expect(report).toContain("1 call booked");
    expect(report).toContain("Soren Pellam");
    expect(report).toContain("booked Tue Dec 15, 10:00 AM ET");
  });

  it("runs from the demo command without a key", () => {
    const env = { ...process.env };
    delete env.XAI_API_KEY;
    env.GROK_MODE = "demo";
    const result = spawnSync(process.execPath, ["--import", "tsx", "src/cli.ts", "demo"], {
      cwd: root,
      encoding: "utf8",
      env,
    });
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain("1 call booked");
    expect(result.stdout).toContain("No email was sent");
  });
});
