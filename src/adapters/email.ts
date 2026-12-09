import type { InboundReply } from "../types.js";

export interface OutboundEmail {
  prospectId: string;
  to: string;
  from: string;
  subject: string;
  body: string;
}

export interface StagedEmail extends OutboundEmail {
  id: string;
  status: "staged";
  provider: string;
}

export interface DoNotContact {
  prospectId: string;
  reason: string;
}

export interface EmailProvider {
  readonly id: string;
  readonly label: string;
  stageOutbound(email: OutboundEmail): Promise<StagedEmail>;
  listInbound(): Promise<InboundReply[]>;
  markDoNotContact(prospectId: string, reason: string): Promise<void>;
}

/**
 * In-memory inbox. Outbound mail is staged and never delivered.
 * Replies are preloaded sample messages, not live mail.
 */
export class DemoEmailProvider implements EmailProvider {
  readonly id = "demo-inbox";
  readonly label = "Demo inbox";
  readonly staged: StagedEmail[] = [];
  readonly doNotContact: DoNotContact[] = [];

  constructor(private readonly inbound: InboundReply[]) {}

  async stageOutbound(email: OutboundEmail): Promise<StagedEmail> {
    const staged: StagedEmail = {
      ...email,
      id: `staged-${email.prospectId}`,
      status: "staged",
      provider: this.id,
    };
    this.staged.push(staged);
    return staged;
  }

  async listInbound(): Promise<InboundReply[]> {
    return this.inbound.map((reply) => ({ ...reply }));
  }

  async markDoNotContact(prospectId: string, reason: string): Promise<void> {
    this.doNotContact.push({ prospectId, reason });
  }
}

function stubProvider(id: string, label: string): EmailProvider {
  const message = `${label} adapter is a stub. It does not read credentials and it does not send mail.`;
  return {
    id,
    label,
    async stageOutbound() {
      throw new Error(message);
    },
    async listInbound() {
      throw new Error(message);
    },
    async markDoNotContact() {
      throw new Error(message);
    },
  };
}

export function createSmartleadStub(): EmailProvider {
  return stubProvider("smartlead", "Smartlead");
}

export function createGmailStub(): EmailProvider {
  return stubProvider("gmail", "Gmail");
}
