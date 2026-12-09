const BOUNCE_MARKERS = [
  "delivery status notification",
  "undeliverable",
  "mail delivery failed",
  "returned mail",
];

export function isBounceMessage(subject: string, body: string): boolean {
  const haystack = `${subject}\n${body}`.toLowerCase();
  return BOUNCE_MARKERS.some((marker) => haystack.includes(marker));
}

export function isHardBounceCode(code: number | string): boolean {
  const numeric = typeof code === "number" ? code : Number(String(code).slice(0, 3));
  return numeric >= 550 && numeric <= 559;
}
