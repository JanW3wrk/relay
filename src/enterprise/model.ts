export const ROLES = ["owner", "admin", "rep", "viewer"] as const;
export type Role = (typeof ROLES)[number];

export interface Member {
  id: string;
  name: string;
  email: string;
  role: Role;
}

export interface OrgPolicy {
  id: string;
  name: string;
  approval: "human" | "auto_low_risk";
  retentionDays: number;
  dailySendLimit: number;
  members: Member[];
  apiKeyPrefix: string;
}

export interface DecisionRecord {
  id: string;
  at: string;
  actor: string;
  role: Role | "system";
  action: string;
  why: string;
  grokCallId: string;
  evidence: string[];
}

export interface BuyingSignal {
  id: string;
  company: string;
  domain: string;
  kind: "funding" | "hiring" | "launch" | "sponsorship" | "exec_post";
  tool: "x_search" | "web_search";
  citation: string;
  seenAt: string;
  whyNow: string;
  triggersOutreach: boolean;
  grokCallId: string;
}

export interface AnalyticsReport {
  repliesByIntent: Record<string, number>;
  bookedCallRate: number;
  medianHoursToFirstResponse: number;
  byRep: { name: string; role: Role; replies: number; booked: number }[];
  byCampaign: { name: string; leads: number; replies: number; booked: number }[];
  tokens: { stage: string; tokens: number | null; note: string }[];
}

const ACTIONS: Record<Role, string[]> = {
  owner: ["read", "export", "approve", "edit", "send", "admin"],
  admin: ["read", "export", "approve", "edit", "send", "admin"],
  rep: ["read", "export", "approve", "edit", "send"],
  viewer: ["read", "export"],
};

export function allows(role: Role, action: string): boolean {
  return ACTIONS[role].includes(action);
}

export function demoOrg(): OrgPolicy {
  return {
    id: "org_vellum_row",
    name: "Vellum Row",
    approval: "human",
    retentionDays: 90,
    dailySendLimit: 40,
    apiKeyPrefix: "relay_demo_public",
    members: [
      { id: "mem_rowan", name: "Rowan Keel", email: "rowan.keel@vellumrow.example", role: "owner" },
      { id: "mem_sable", name: "Sable Orth", email: "sable.orth@vellumrow.example", role: "admin" },
      { id: "mem_kit", name: "Kit Marrow", email: "kit.marrow@vellumrow.example", role: "rep" },
      { id: "mem_wynn", name: "Wynn Pell", email: "wynn.pell@vellumrow.example", role: "viewer" },
    ],
  };
}

const UNKNOWN_ACTOR: Member = { id: "", name: "Unknown actor", email: "", role: "viewer" };

/**
 * Resolves the acting member. A missing or unknown id is a viewer, never the owner,
 * so a request that does not say who is acting cannot approve.
 */
export function memberById(org: OrgPolicy, id: string | undefined): Member {
  if (!id) return UNKNOWN_ACTOR;
  return org.members.find((member) => member.id === id) ?? UNKNOWN_ACTOR;
}
