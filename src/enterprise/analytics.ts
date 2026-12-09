import type { PipelineState } from "../types.js";
import type { AnalyticsReport, Role } from "./model.js";

export function buildAnalytics(outreach: PipelineState, finderLeads: number): AnalyticsReport {
  const replies = outreach.summary.repliesClassified;
  const hours = outreach.leads
    .map((lead) => lead.inbound?.receivedAt)
    .filter((value): value is string => Boolean(value))
    .map((received) => (Date.parse(received) - Date.parse("2026-12-06T16:00:00.000Z")) / 36e5)
    .sort((a, b) => a - b);
  const mid = hours.length === 0 ? 0 : hours[Math.floor(hours.length / 2)] ?? 0;
  return {
    repliesByIntent: { ...outreach.summary.byLabel },
    bookedCallRate: replies === 0 ? 0 : Math.round((outreach.summary.callsBooked / replies) * 100),
    medianHoursToFirstResponse: Math.round(mid),
    byRep: [
      { name: "Rowan Keel", role: "owner" as Role, replies, booked: outreach.summary.callsBooked },
      { name: "Kit Marrow", role: "rep" as Role, replies: 0, booked: 0 },
    ],
    byCampaign: [
      { name: "Reply desk", leads: outreach.leads.length, replies, booked: outreach.summary.callsBooked },
      { name: "Creator sponsors", leads: finderLeads, replies: 0, booked: 0 },
    ],
    tokens: [
      { stage: "signals", tokens: null, note: "Demo replay. A live x_search response would report server-side tool usage. None was called." },
      { stage: "triage", tokens: null, note: "classify_reply fixtures. No usage object." },
      { stage: "voice", tokens: null, note: "Text brief only unless XAI_VOICE=1 and a key are both set." },
    ],
  };
}
