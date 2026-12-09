import { createHash, timingSafeEqual } from "node:crypto";

/** Length-safe, constant-time comparison. Both sides are hashed first so lengths never leak. An empty expected secret never matches. */
export function secretsMatch(expected: string, presented: string | undefined): boolean {
  if (!expected || presented === undefined) return false;
  const a = createHash("sha256").update(expected).digest();
  const b = createHash("sha256").update(presented).digest();
  return timingSafeEqual(a, b);
}
