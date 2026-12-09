export interface Connection {
  id: string;
  label: string;
  state: "ready" | "replay" | "off" | "not_wired";
  detail: string;
}

function on(value: string | undefined): boolean {
  return Boolean(value?.trim());
}

export function describeProductConnections(input: {
  mode: "demo" | "live";
  apiKey: string;
  voiceEnabled: boolean;
  smtp: unknown;
  imap: unknown;
  google: unknown;
  smartlead: unknown;
  verifierUrl: string;
  calcom?: string;
  calendly?: string;
}): Connection[] {
  const env: NodeJS.ProcessEnv = {
    XAI_API_KEY: input.apiKey,
    XAI_VOICE: input.voiceEnabled ? "1" : "0",
    SMTP_HOST: input.smtp ? "set" : "",
    SMTP_FROM: input.smtp ? "set" : "",
    IMAP_HOST: input.imap ? "set" : "",
    IMAP_USER: input.imap ? "set" : "",
    GOOGLE_CLIENT_ID: input.google ? "set" : "",
    GOOGLE_CLIENT_SECRET: input.google ? "set" : "",
    GOOGLE_REFRESH_TOKEN: input.google ? "set" : "",
    SMARTLEAD_API_KEY: input.smartlead ? "set" : "",
    SMARTLEAD_CAMPAIGN_ID: input.smartlead ? "set" : "",
    VERIFIER_URL: input.verifierUrl,
    CALCOM_BOOKING_URL: input.calcom ?? "",
    CALENDLY_BOOKING_URL: input.calendly ?? "",
  };
  return describeConnections(env, input.mode);
}

export function describeConnections(env: NodeJS.ProcessEnv, mode: "demo" | "live"): Connection[] {
  const google = on(env.GOOGLE_CLIENT_ID) && on(env.GOOGLE_CLIENT_SECRET) && on(env.GOOGLE_REFRESH_TOKEN);
  const smtp = on(env.SMTP_HOST) && on(env.SMTP_FROM);
  const imap = on(env.IMAP_HOST) && on(env.IMAP_USER);
  const smartlead = on(env.SMARTLEAD_API_KEY) && on(env.SMARTLEAD_CAMPAIGN_ID);
  const voice = env.XAI_VOICE === "1" && on(env.XAI_API_KEY);
  return [
    {
      id: "grok",
      label: "Grok",
      state: mode === "live" && on(env.XAI_API_KEY) ? "ready" : "replay",
      detail: mode === "live" ? "Responses API, tools, and structured outputs." : "Recorded responses. No network.",
    },
    {
      id: "web-search",
      label: "Web and X search",
      state: mode === "live" && on(env.XAI_API_KEY) ? "ready" : "replay",
      detail: mode === "live" ? "Server-side web_search and x_search." : "Fictional corpus replayed through the same tool names.",
    },
    {
      id: "smtp",
      label: "SMTP",
      state: smtp ? "ready" : "off",
      detail: smtp ? `Host ${env.SMTP_HOST}` : "Set SMTP_HOST and SMTP_FROM to send.",
    },
    {
      id: "imap",
      label: "IMAP",
      state: imap ? "ready" : "off",
      detail: imap ? `Host ${env.IMAP_HOST}` : "Set IMAP_HOST and IMAP_USER to poll a mailbox.",
    },
    {
      id: "gmail",
      label: "Gmail",
      state: "not_wired",
      detail: "Not wired yet. A Gmail send client exists, but nothing calls it. Send goes through SMTP.",
    },
    {
      id: "smartlead",
      label: "Smartlead",
      state: smartlead ? "ready" : "off",
      detail: "Reply webhook only. Campaign push is not wired yet; nothing calls it.",
    },
    {
      id: "gcal",
      label: "Google Calendar",
      state: "not_wired",
      detail: "Not wired yet. A free/busy and event client exists, but nothing calls it. Booking uses the fixture calendar.",
    },
    {
      id: "calcom",
      label: "Cal.com",
      state: "not_wired",
      detail: "Not wired yet. The link helper exists, but nothing appends the link to booking copy.",
    },
    {
      id: "calendly",
      label: "Calendly",
      state: "not_wired",
      detail: "Not wired yet. The link helper exists, but nothing appends the link to booking copy.",
    },
    {
      id: "verifier",
      label: "Email verifier",
      state: on(env.VERIFIER_URL) ? "ready" : "off",
      detail: on(env.VERIFIER_URL) ? "Generic HTTP verifier plus MX lookup." : "MX lookup always runs before a real send. Set VERIFIER_URL for catch-all detection.",
    },
    {
      id: "voice",
      label: "Grok Voice",
      state: voice ? "ready" : "off",
      detail: voice ? "Call prep can request speech from /v1/tts." : "Set XAI_VOICE=1 and XAI_API_KEY to synthesize a follow-up.",
    },
  ];
}
