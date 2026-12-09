import { describe, expect, it } from "vitest";
import { parseCsv } from "../src/finder/pipeline.js";
import { DEMO_CSV } from "../src/finder/pipeline.js";
import { runDemoWorkspace } from "../src/workspace.js";

describe("lead finder", () => {
  it("sources, scores, suppresses, and queues three fictional companies", async () => {
    const workspace = await runDemoWorkspace({ GROK_MODE: "demo" });
    const finder = workspace.finder;
    expect(finder.sourced).toBe(11);
    expect(finder.companies).toBe(6);
    expect(finder.qualified.map((lead) => lead.domain).sort()).toEqual([
      "driftloop.example",
      "lumenpantry.example",
      "snipstack.example",
    ]);
    expect(finder.qualified.every((lead) => lead.email.endsWith(".example"))).toBe(true);
    expect(JSON.stringify(finder)).not.toContain("\u2014");

    const quality = finder.stages.find((stage) => stage.id === "quality");
    expect(quality?.items.find((item) => item.subtitle === "marrowmail.example")?.status).toBe("dropped");
    expect(quality?.reasoning.join(" ")).toMatch(/Suppressed/);

    const people = finder.stages.find((stage) => stage.id === "people");
    expect(people?.items.find((item) => item.title === "Ren Sato")?.status).toBe("dropped");

    const companies = finder.stages.find((stage) => stage.id === "companies");
    expect(companies?.items.find((item) => item.subtitle === "brineworks.example")?.status).toBe("dropped");
    expect(companies?.items.find((item) => item.subtitle === "kettleband.example")?.score).toBe(46);

    const source = finder.stages.find((stage) => stage.id === "source");
    expect(source?.tools.map((tool) => tool.name)).toEqual(["web_search", "x_search"]);
    expect(source?.reasoning.join(" ")).toMatch(/Lumenpantry appeared/);

    expect(parseCsv(DEMO_CSV).map((row) => row.domain)).toEqual(["marrowmail.example"]);
    expect(workspace.metrics.leadsFound).toBe(3);
    expect(workspace.metrics.callsBooked).toBe(1);
    expect(workspace.metrics.positiveRate).toBe(14);
  });
});
