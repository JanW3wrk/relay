import type { BuyingSignal, DecisionRecord } from "./model.js";

/** Fictional public posts. Demo mode replays these as x_search and web_search evidence. */
export const DEMO_SIGNALS: BuyingSignal[] = [
  {
    id: "sig_lumenpantry",
    company: "Lumenpantry",
    domain: "lumenpantry.example",
    kind: "sponsorship",
    tool: "x_search",
    citation: "Fictional post by @example_skillet_demo: Lumenpantry is sponsoring the next season.",
    seenAt: "2026-12-07T13:10:00.000Z",
    whyNow: "A sponsor mention on X is a live buying signal. The partnerships desk is the buyer.",
    triggersOutreach: true,
    grokCallId: "demo:x_search:lumenpantry",
  },
  {
    id: "sig_driftloop",
    company: "Driftloop",
    domain: "driftloop.example",
    kind: "hiring",
    tool: "x_search",
    citation: "Fictional post by @example_driftloop_demo: hiring a partnerships lead for creator replies.",
    seenAt: "2026-12-07T12:02:00.000Z",
    whyNow: "A hiring post says the reply desk is overloaded. That is the moment to offer booking, not more sending.",
    triggersOutreach: true,
    grokCallId: "demo:x_search:driftloop",
  },
  {
    id: "sig_snipstack",
    company: "Snipstack",
    domain: "snipstack.example",
    kind: "launch",
    tool: "web_search",
    citation: "Fictional launch note at snipstack.example/news naming Paper Terrace as the season sponsor.",
    seenAt: "2026-12-06T18:40:00.000Z",
    whyNow: "A fresh launch page is evidence the company is spending on creators this month.",
    triggersOutreach: true,
    grokCallId: "demo:web_search:snipstack",
  },
  {
    id: "sig_brineworks",
    company: "Brineworks",
    domain: "brineworks.example",
    kind: "funding",
    tool: "web_search",
    citation: "Fictional funding note: Brineworks raised a Series B for factory sensors.",
    seenAt: "2026-12-05T09:00:00.000Z",
    whyNow: "Funding alone is not a fit. No creator post, so Grok does not open a thread.",
    triggersOutreach: false,
    grokCallId: "demo:web_search:brineworks",
  },
];

export function signalDecisions(signals: BuyingSignal[]): DecisionRecord[] {
  return signals.map((signal) => ({
    id: `dec_${signal.id}`,
    at: signal.seenAt,
    actor: "Grok",
    role: "system",
    action: signal.triggersOutreach ? "queue_outreach" : "watch_only",
    why: signal.whyNow,
    grokCallId: signal.grokCallId,
    evidence: [`${signal.tool}: ${signal.citation}`],
  }));
}
