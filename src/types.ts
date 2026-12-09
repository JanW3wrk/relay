export const REPLY_LABELS = [
  "interested",
  "question",
  "objection",
  "not_now",
  "unsubscribe",
  "out_of_office",
  "wrong_person",
] as const;

export type ReplyLabel = (typeof REPLY_LABELS)[number];

export const NEXT_ACTIONS = [
  "book_call",
  "answer_question",
  "handle_objection",
  "nurture",
  "suppress",
  "wait",
  "reroute",
] as const;

export type NextAction = (typeof NEXT_ACTIONS)[number];

export const STAGES = [
  "awaiting_reply",
  "reply_ready",
  "booked",
  "nurture",
  "suppressed",
  "paused",
  "rerouted",
] as const;

export type Stage = (typeof STAGES)[number];

export interface Prospect {
  id: string;
  name: string;
  title: string;
  company: string;
  email: string;
  /** Short fictional public notes. The Researcher only receives these through a tool call. */
  dossier: string[];
}

export interface InboundReply {
  prospectId: string;
  from: string;
  subject: string;
  body: string;
  receivedAt: string;
}

export interface ResearchBrief {
  companySummary: string;
  prospectRole: string;
  likelyPriorities: string[];
  personalizationHooks: string[];
  risks: string[];
  recommendedAngle: string;
  confidence: number;
}

export interface OutreachEmail {
  subject: string;
  body: string;
  personalizationUsed: string[];
  callToAction: string;
}

export interface Classification {
  label: ReplyLabel;
  confidence: number;
  rationale: string;
  signals: string[];
  suggestedNextAction: NextAction;
}

export interface ReplyDraft {
  subject: string;
  body: string;
  tone: string;
  includesBookingAsk: boolean;
  suppressFurtherEmail: boolean;
}

export interface Booking {
  bookingId: string;
  slotId: string;
  startsAt: string;
  endsAt: string;
  label: string;
  subject: string;
  body: string;
}

export interface ToolTrace {
  name: string;
  arguments: Record<string, unknown>;
}

export interface LeadRecord {
  prospect: Prospect;
  research: ResearchBrief;
  researchTools: ToolTrace[];
  outreach: OutreachEmail;
  stagedEmailId: string;
  inbound: InboundReply | null;
  classification: Classification | null;
  classifyTools: ToolTrace[];
  draft: ReplyDraft | null;
  booking: Booking | null;
  bookingTools: ToolTrace[];
  stage: Stage;
  doNotContact: boolean;
}

export interface AdapterStatus {
  id: string;
  label: string;
  status: string;
}

export interface PipelineSummary {
  prospects: number;
  emailsStaged: number;
  repliesClassified: number;
  callsBooked: number;
  byLabel: Record<ReplyLabel, number>;
}

export interface PipelineState {
  product: "Relay";
  generatedAt: string;
  mode: "demo" | "live";
  model: string;
  api: string;
  notice: string;
  summary: PipelineSummary;
  adapters: AdapterStatus[];
  leads: LeadRecord[];
}

export interface Sender {
  name: string;
  email: string;
  product: string;
}
