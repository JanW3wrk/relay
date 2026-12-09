import { googleAccessToken, type GoogleOAuthConfig } from "./gmail.js";

export interface BusySlot {
  start: string;
  end: string;
}

export async function googleFreeBusy(
  config: GoogleOAuthConfig,
  calendarId: string,
  timeMin: string,
  timeMax: string,
  fetchImpl: typeof fetch = fetch,
): Promise<BusySlot[]> {
  const token = await googleAccessToken(config, fetchImpl);
  const response = await fetchImpl("https://www.googleapis.com/calendar/v3/freeBusy", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ timeMin, timeMax, items: [{ id: calendarId }] }),
  });
  if (!response.ok) throw new Error(`Google free/busy failed (${response.status}).`);
  const json = (await response.json()) as { calendars?: Record<string, { busy?: BusySlot[] }> };
  return json.calendars?.[calendarId]?.busy ?? [];
}

export async function createGoogleEvent(
  config: GoogleOAuthConfig,
  calendarId: string,
  event: { summary: string; description: string; start: string; end: string; attendee: string },
  fetchImpl: typeof fetch = fetch,
): Promise<{ id: string; hangoutLink: string | null }> {
  const token = await googleAccessToken(config, fetchImpl);
  const response = await fetchImpl(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?conferenceDataVersion=1`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        summary: event.summary,
        description: event.description,
        start: { dateTime: event.start },
        end: { dateTime: event.end },
        attendees: [{ email: event.attendee }],
        conferenceData: {
          createRequest: { requestId: `relay-${event.start}`, conferenceSolutionKey: { type: "hangoutsMeet" } },
        },
      }),
    },
  );
  if (!response.ok) throw new Error(`Google event create failed (${response.status}).`);
  const json = (await response.json()) as { id?: string; hangoutLink?: string };
  return { id: json.id ?? "", hangoutLink: json.hangoutLink ?? null };
}
