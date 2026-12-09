import { toBase64Url, type OutboundMail, buildRfc822 } from "../ops/mail.js";

export interface GoogleOAuthConfig {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}

export async function googleAccessToken(config: GoogleOAuthConfig, fetchImpl: typeof fetch = fetch): Promise<string> {
  const body = new URLSearchParams({
    client_id: config.clientId,
    client_secret: config.clientSecret,
    refresh_token: config.refreshToken,
    grant_type: "refresh_token",
  });
  const response = await fetchImpl("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!response.ok) throw new Error(`Google token request failed (${response.status}).`);
  const json = (await response.json()) as { access_token?: string };
  if (!json.access_token) throw new Error("Google token response had no access_token.");
  return json.access_token;
}

export async function sendGmail(config: GoogleOAuthConfig, mail: OutboundMail, fetchImpl: typeof fetch = fetch): Promise<{ id: string }> {
  const token = await googleAccessToken(config, fetchImpl);
  const raw = toBase64Url(buildRfc822(mail));
  const response = await fetchImpl("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ raw }),
  });
  if (!response.ok) throw new Error(`Gmail send failed (${response.status}).`);
  const json = (await response.json()) as { id?: string };
  return { id: json.id ?? mail.messageId };
}
