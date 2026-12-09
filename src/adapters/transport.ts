import nodemailer from "nodemailer";
import { ImapFlow } from "imapflow";
import { buildRfc822, type OutboundMail } from "../ops/mail.js";

export interface SentMessage {
  messageId: string;
  accepted: string[];
}

export interface SmtpConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  from: string;
}

export async function sendSmtp(config: SmtpConfig, mail: OutboundMail): Promise<SentMessage> {
  const transport = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.port === 465,
    auth: config.user ? { user: config.user, pass: config.password } : undefined,
  });
  const info = await transport.sendMail({
    from: mail.from || config.from,
    to: mail.to,
    subject: mail.subject,
    text: mail.body,
    messageId: mail.messageId,
    inReplyTo: mail.inReplyTo || undefined,
    references: mail.references || undefined,
    headers: mail.unsubscribeMailto
      ? {
          "List-Unsubscribe": `<mailto:${mail.unsubscribeMailto}>`,
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        }
      : undefined,
  });
  return { messageId: info.messageId, accepted: info.accepted.map(String) };
}

export interface ImapConfig {
  host: string;
  port: number;
  user: string;
  password: string;
}

export interface PolledMessage {
  from: string;
  subject: string;
  body: string;
  messageId: string;
}

export async function pollImap(config: ImapConfig, limit = 20): Promise<PolledMessage[]> {
  const client = new ImapFlow({
    host: config.host,
    port: config.port,
    secure: config.port === 993,
    auth: { user: config.user, pass: config.password },
  });
  await client.connect();
  const lock = await client.getMailboxLock("INBOX");
  const found: PolledMessage[] = [];
  try {
    const mailbox = client.mailbox;
    const exists = mailbox && typeof mailbox === "object" && "exists" in mailbox ? Number(mailbox.exists) : 0;
    if (!exists) return [];
    const start = Math.max(1, exists - limit + 1);
    for await (const message of client.fetch(`${start}:*`, { envelope: true, source: true })) {
      const envelope = message.envelope;
      const from = envelope?.from?.[0]?.address ?? "";
      found.push({
        from,
        subject: envelope?.subject ?? "",
        body: message.source?.toString("utf8") ?? "",
        messageId: envelope?.messageId ?? "",
      });
    }
  } finally {
    lock.release();
    await client.logout();
  }
  return found;
}

export function previewRfc822(mail: OutboundMail): string {
  return buildRfc822(mail);
}
