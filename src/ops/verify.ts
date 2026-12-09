import { promises as dns } from "node:dns";

export interface Verification {
  email: string;
  mx: boolean;
  catchAll: boolean;
  provider: string;
  note: string;
}

export interface EmailVerifier {
  id: string;
  verify(email: string): Promise<Pick<Verification, "catchAll" | "note"> | null>;
}

export function canSend(result: Verification): boolean {
  return result.mx && !result.catchAll;
}

export async function checkMx(domain: string, resolve: (domain: string) => Promise<unknown[]> = dns.resolveMx): Promise<boolean> {
  if (!domain || domain.endsWith(".example") || domain === "example") return false;
  try {
    const records = await resolve(domain);
    return records.length > 0;
  } catch {
    return false;
  }
}

export function createHttpVerifier(url: string, apiKey: string, fetchImpl: typeof fetch = fetch): EmailVerifier {
  return {
    id: "http-verifier",
    async verify(email) {
      const response = await fetchImpl(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email }),
      });
      if (!response.ok) {
        return { catchAll: false, note: `Verifier returned ${response.status}.` };
      }
      const body = (await response.json()) as { catch_all?: boolean; catchAll?: boolean; note?: string };
      return {
        catchAll: Boolean(body.catch_all ?? body.catchAll),
        note: body.note ?? "Verifier response received.",
      };
    },
  };
}

export async function verifyAddress(
  email: string,
  options: { verifier?: EmailVerifier; resolveMx?: (domain: string) => Promise<unknown[]> } = {},
): Promise<Verification> {
  const domain = email.split("@")[1] ?? "";
  const mx = await checkMx(domain, options.resolveMx);
  const remote = options.verifier ? await options.verifier.verify(email) : null;
  const catchAll = remote?.catchAll ?? false;
  return {
    email,
    mx,
    catchAll,
    provider: options.verifier?.id ?? "mx",
    note: remote?.note ?? (mx ? "MX records exist." : "No MX records. Not eligible for an active send."),
  };
}
