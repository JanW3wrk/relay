const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const PHONE = /\b\d{3}[-.\s]\d{3}[-.\s]\d{4}\b/g;

export function redactPii(text: string): string {
  return text.replace(EMAIL, "[email]").replace(PHONE, "[phone]");
}

export function pastRetention(at: string, retentionDays: number, now: string): boolean {
  const age = Date.parse(now) - Date.parse(at);
  return age > retentionDays * 24 * 60 * 60 * 1000;
}

export function exportAuditCsv(rows: { at: string; actor: string; action: string; why: string; grokCallId: string }[]): string {
  const lines = ["at,actor,action,why,grok_call_id"];
  for (const row of rows) {
    lines.push(
      [row.at, row.actor, row.action, redactPii(row.why), row.grokCallId]
        .map((cell) => `"${cell.replaceAll('"', '""')}"`)
        .join(","),
    );
  }
  return `${lines.join("\n")}\n`;
}
