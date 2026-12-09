import type { ToolTrace } from "../types.js";

export interface SuppressionEntry {
  domain: string;
  reason: string;
}

export interface FinderItem {
  id: string;
  title: string;
  subtitle: string;
  status: "kept" | "dropped" | "queued";
  reason: string;
  score?: number;
}

export interface FinderStage {
  id: "source" | "companies" | "people" | "enrich" | "quality" | "campaign";
  title: string;
  summary: string;
  reasoning: string[];
  tools: ToolTrace[];
  items: FinderItem[];
}

export interface QualifiedLead {
  id: string;
  name: string;
  title: string;
  company: string;
  domain: string;
  email: string;
  score: number;
  whyFit: string;
  subject: string;
  body: string;
  sources: string[];
}

export interface FinderRun {
  icp: string;
  scoreFloor: number;
  sourced: number;
  companies: number;
  qualified: QualifiedLead[];
  stages: FinderStage[];
}
