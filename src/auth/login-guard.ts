import type { IncomingMessage } from "node:http";

export interface LoginGuard {
  locked(key: string, now: number): boolean;
  failure(key: string, now: number): void;
  success(key: string): void;
}

interface Row {
  count: number;
  firstAt: number;
  lockedUntil: number;
}

/**
 * Locks a client key out of /api/login after `maxFailures` wrong passwords inside
 * `windowMs`. Failures older than the window are forgotten, so 4 misses plus 1 a week
 * later does not lock. A lock lasts `lockMs`.
 */
export function createLoginGuard(maxFailures = 5, lockMs = 15 * 60 * 1000, windowMs = 15 * 60 * 1000): LoginGuard {
  const rows = new Map<string, Row>();

  function prune(now: number): void {
    for (const [key, row] of rows) {
      const lockOver = row.lockedUntil <= now;
      const windowOver = now - row.firstAt >= windowMs;
      if (lockOver && windowOver) rows.delete(key);
    }
  }

  return {
    locked(key, now) {
      prune(now);
      const row = rows.get(key);
      return Boolean(row && row.lockedUntil > now);
    },
    failure(key, now) {
      prune(now);
      let row = rows.get(key);
      if (!row || (row.lockedUntil <= now && now - row.firstAt >= windowMs)) {
        row = { count: 0, firstAt: now, lockedUntil: 0 };
      }
      row.count += 1;
      if (row.count >= maxFailures) row.lockedUntil = now + lockMs;
      rows.set(key, row);
    },
    success(key) {
      rows.delete(key);
    },
  };
}

export interface ProxyTrust {
  /** TRUST_PROXY=1: Relay sits behind exactly one trusted proxy. */
  trustProxy: boolean;
  /** FLY_APP_NAME is set, so the proxy is Fly's and Fly-Client-IP is set by it. */
  onFly: boolean;
}

/**
 * The key the lockout counts against. Without TRUST_PROXY this is the socket address.
 * Behind a proxy that is the proxy itself, so set TRUST_PROXY=1 there. Then:
 * - on Fly (FLY_APP_NAME set), Fly-Client-IP, which Fly's proxy sets itself;
 * - anywhere else, the last X-Forwarded-For entry, the one the proxy appended.
 * Fly-Client-IP is ignored off Fly, because any client can send it there.
 */
export function clientKey(req: IncomingMessage, trust: ProxyTrust): string {
  if (trust.trustProxy) {
    if (trust.onFly) {
      const fly = req.headers["fly-client-ip"]?.toString().trim();
      if (fly) return fly;
    }
    const forwarded = req.headers["x-forwarded-for"]?.toString().split(",").map((part) => part.trim()).filter(Boolean);
    const last = forwarded?.[forwarded.length - 1];
    if (last) return last;
  }
  return req.socket.remoteAddress ?? "local";
}
