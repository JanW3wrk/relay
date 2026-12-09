import { performance } from "node:perf_hooks";
import { runDemoWorkspace } from "../workspace.js";
import { LABELED_REPLIES } from "./set.js";
import type { ReplyLabel } from "../types.js";

export interface StageReport {
  stage: string;
  latencyMs: number;
  tokens: number | null;
  note: string;
}

export interface EvalReport {
  mode: "demo" | "live";
  fixtureCorrect: number;
  fixtureTotal: number;
  fixtureAccuracy: number;
  holdoutScored: number;
  holdoutCorrect: number;
  holdoutNote: string;
  stages: StageReport[];
  misses: { id: string; expected: ReplyLabel; actual: ReplyLabel | null }[];
}

export async function runOfflineEval(): Promise<EvalReport> {
  const started = performance.now();
  const workspace = await runDemoWorkspace({ GROK_MODE: "demo" });
  const latencyMs = Math.round(performance.now() - started);
  const byId = new Map(workspace.outreach.leads.map((lead) => [lead.prospect.id, lead.classification?.label ?? null]));
  const fixtures = LABELED_REPLIES.filter((row) => !row.holdout);
  const misses = fixtures
    .filter((row) => byId.get(row.id) !== row.label)
    .map((row) => ({ id: row.id, expected: row.label, actual: byId.get(row.id) ?? null }));
  const correct = fixtures.length - misses.length;
  return {
    mode: "demo",
    fixtureCorrect: correct,
    fixtureTotal: fixtures.length,
    fixtureAccuracy: fixtures.length ? correct / fixtures.length : 0,
    holdoutScored: 0,
    holdoutCorrect: 0,
    holdoutNote:
      "Only the fixture replies are scored. There is no live scoring path yet. This process did not call the API, so there is no token cost to report.",
    stages: [
      {
        stage: "workspace",
        latencyMs,
        tokens: null,
        note: "Local replay of recorded Grok turns. usage is only present on a live Responses API body.",
      },
      {
        stage: "finder",
        latencyMs,
        tokens: null,
        note: `${workspace.finder.sourced} source hits, ${workspace.finder.qualified.length} qualified.`,
      },
      {
        stage: "triage",
        latencyMs,
        tokens: null,
        note: `${workspace.outreach.summary.repliesClassified} fixture replies classified.`,
      },
    ],
    misses,
  };
}

export function formatEvalReport(report: EvalReport): string {
  const percent = Math.round(report.fixtureAccuracy * 100);
  return [
    `Relay eval  ${report.mode}`,
    `Fixture classification ${report.fixtureCorrect}/${report.fixtureTotal} (${percent}%).`,
    report.holdoutNote,
    ...report.stages.map((stage) => `${stage.stage}: ${stage.latencyMs} ms. tokens=${stage.tokens ?? "n/a"}. ${stage.note}`),
    ...report.misses.map((miss) => `miss ${miss.id}: expected ${miss.expected}, got ${miss.actual}`),
  ].join("\n");
}
