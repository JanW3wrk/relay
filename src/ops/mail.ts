export interface OutboundMail {
  from: string;
  to: string;
  subject: string;
  body: string;
  messageId: string;
  inReplyTo?: string | null;
  references?: string | null;
  unsubscribeMailto?: string | null;
}

export function buildRfc822(mail: OutboundMail): string {
  const headers = [
    `From: ${mail.from}`,
    `To: ${mail.to}`,
    `Subject: ${mail.subject}`,
    `Message-ID: ${mail.messageId}`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=utf-8",
  ];
  if (mail.inReplyTo) headers.push(`In-Reply-To: ${mail.inReplyTo}`);
  if (mail.references) headers.push(`References: ${mail.references}`);
  if (mail.unsubscribeMailto) {
    headers.push(`List-Unsubscribe: <mailto:${mail.unsubscribeMailto}>`);
    headers.push("List-Unsubscribe-Post: List-Unsubscribe=One-Click");
  }
  return `${headers.join("\r\n")}\r\n\r\n${mail.body}\r\n`;
}

export function messageIdFor(key: string): string {
  return `<relay.${key}@relay.example>`;
}

export function toBase64Url(rfc822: string): string {
  return Buffer.from(rfc822, "utf8").toString("base64url");
}
