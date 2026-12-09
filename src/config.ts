export const DEFAULT_MODEL = "grok-4.7";
export const DEFAULT_BASE_URL = "https://api.x.ai/v1";
export const DEFAULT_PORT = 4173;

export interface AppConfig {
  mode: "demo" | "live";
  apiKey: string;
  model: string;
  baseUrl: string;
  port: number;
  host: string;
  databaseUrl: string;
  readOnly: boolean;
  adminPassword: string;
  voiceEnabled: boolean;
  voiceId: string;
  unsubscribeMailto: string;
  smtp: { host: string; port: number; user: string; password: string; from: string } | null;
  imap: { host: string; port: number; user: string; password: string } | null;
  google: { clientId: string; clientSecret: string; refreshToken: string; calendarId: string } | null;
  smartlead: { apiKey: string; campaignId: string; webhookSecret: string } | null;
  verifierUrl: string;
  verifierKey: string;
  webhookSourceSecret: string;
  workerIntervalMs: number;
  /** Bearer key for GET /api/v1/*. */
  relayApiKey: string;
  /** Adds the Secure flag to the session cookie. */
  cookieSecure: boolean;
  /** Use the proxy's client address for the login lockout. Set only behind one trusted proxy. */
  trustProxy: boolean;
  /** FLY_APP_NAME is set: running on Fly, so Fly-Client-IP comes from Fly's proxy. */
  onFly: boolean;
}

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

export function isLoopbackHost(host: string): boolean {
  const value = host.trim().toLowerCase();
  return LOOPBACK_HOSTS.has(value) || value.startsWith("127.");
}

/**
 * Returns an error message when a writable server with real credentials would
 * listen on a non-loopback address without ADMIN_PASSWORD. Every /api route is
 * open when ADMIN_PASSWORD is empty, so such a server lets anyone edit and send
 * mail, change settings, import leads, and spend Grok credits.
 */
export function exposureError(config: AppConfig, host: string): string | null {
  if (isLoopbackHost(host) || config.adminPassword || config.readOnly) return null;
  const credentials = [
    config.apiKey && "XAI_API_KEY",
    config.smtp && "SMTP",
    config.imap && "IMAP",
    config.google && "Google OAuth",
    config.smartlead && "Smartlead",
    config.verifierKey && "VERIFIER_API_KEY",
  ].filter(Boolean);
  if (credentials.length === 0) return null;
  return (
    `Refusing to listen on ${host} without ADMIN_PASSWORD while ${credentials.join(", ")} ` +
    "credentials are set. Anyone who reached the URL could send mail and change settings. " +
    "Set ADMIN_PASSWORD, set READ_ONLY_DEMO=1, or bind HOST=127.0.0.1."
  );
}

export function resolveConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const apiKey = env.XAI_API_KEY?.trim() ?? "";
  const requested = env.GROK_MODE?.trim().toLowerCase() ?? "";
  let mode: "demo" | "live";

  if (requested === "demo") {
    mode = "demo";
  } else if (requested === "live") {
    mode = "live";
  } else if (requested === "") {
    mode = apiKey ? "live" : "demo";
  } else {
    throw new Error('GROK_MODE must be "demo", "live", or empty.');
  }

  if (mode === "live" && !apiKey) {
    throw new Error("GROK_MODE=live requires XAI_API_KEY. Unset GROK_MODE to run the offline demo.");
  }

  const port = Number(env.PORT ?? DEFAULT_PORT);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error("PORT must be an integer from 0 to 65535.");
  }

  const googleReady = Boolean(env.GOOGLE_CLIENT_ID?.trim() && env.GOOGLE_CLIENT_SECRET?.trim() && env.GOOGLE_REFRESH_TOKEN?.trim());
  const smtpReady = Boolean(env.SMTP_HOST?.trim() && env.SMTP_FROM?.trim());
  const imapReady = Boolean(env.IMAP_HOST?.trim() && env.IMAP_USER?.trim());
  const smartleadReady = Boolean(env.SMARTLEAD_API_KEY?.trim() && env.SMARTLEAD_CAMPAIGN_ID?.trim());

  return {
    mode,
    apiKey,
    model: env.XAI_MODEL?.trim() || DEFAULT_MODEL,
    baseUrl: (env.XAI_BASE_URL?.trim() || DEFAULT_BASE_URL).replace(/\/+$/, ""),
    port,
    host: env.HOST?.trim() || "127.0.0.1",
    databaseUrl:
      env.DATABASE_URL?.trim() ||
      (env.VITEST || process.env.VITEST ? ":memory:" : "file:./data/relay.sqlite"),
    readOnly: env.READ_ONLY_DEMO === "1",
    adminPassword: env.ADMIN_PASSWORD?.trim() ?? "",
    voiceEnabled: env.XAI_VOICE === "1",
    voiceId: env.XAI_VOICE_ID?.trim() || "eve",
    unsubscribeMailto: env.UNSUBSCRIBE_MAILTO?.trim() || "",
    smtp: smtpReady
      ? {
          host: env.SMTP_HOST!.trim(),
          port: Number(env.SMTP_PORT || 587),
          user: env.SMTP_USER?.trim() ?? "",
          password: env.SMTP_PASSWORD ?? "",
          from: env.SMTP_FROM!.trim(),
        }
      : null,
    imap: imapReady
      ? {
          host: env.IMAP_HOST!.trim(),
          port: Number(env.IMAP_PORT || 993),
          user: env.IMAP_USER!.trim(),
          password: env.IMAP_PASSWORD ?? "",
        }
      : null,
    google: googleReady
      ? {
          clientId: env.GOOGLE_CLIENT_ID!.trim(),
          clientSecret: env.GOOGLE_CLIENT_SECRET!.trim(),
          refreshToken: env.GOOGLE_REFRESH_TOKEN!.trim(),
          calendarId: env.GOOGLE_CALENDAR_ID?.trim() || "primary",
        }
      : null,
    smartlead: smartleadReady
      ? {
          apiKey: env.SMARTLEAD_API_KEY!.trim(),
          campaignId: env.SMARTLEAD_CAMPAIGN_ID!.trim(),
          webhookSecret: env.SMARTLEAD_WEBHOOK_SECRET?.trim() ?? "",
        }
      : null,
    verifierUrl: env.VERIFIER_URL?.trim() ?? "",
    verifierKey: env.VERIFIER_API_KEY ?? "",
    webhookSourceSecret: env.WEBHOOK_SOURCE_SECRET?.trim() ?? "",
    workerIntervalMs: Number(env.WORKER_INTERVAL_MS || 5000),
    relayApiKey: env.RELAY_API_KEY?.trim() ?? "",
    cookieSecure: env.COOKIE_SECURE === "1",
    trustProxy: env.TRUST_PROXY === "1",
    onFly: Boolean(env.FLY_APP_NAME?.trim()),
  };
}
