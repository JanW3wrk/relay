import type { AppConfig } from "../config.js";

export interface CallPrep {
  leadName: string;
  brief: string;
  voiceId: string;
  audioPath: string | null;
  live: boolean;
  note: string;
}

export function demoCallPrep(leadName: string, company: string, why: string): CallPrep {
  return {
    leadName,
    brief: [
      `Call prep for ${leadName} at ${company}.`,
      why || "They asked for a short walkthrough.",
      "Open with the specific reason they replied. Confirm 30 minutes. Do not add a new pitch on the call.",
      "If they go quiet, ask which reply in their inbox is the one that should have become a meeting.",
    ].join(" "),
    voiceId: "eve",
    audioPath: null,
    live: false,
    note: "Text brief only. Set XAI_VOICE=1 and XAI_API_KEY to request audio from POST /v1/tts. This demo did not call the voice API.",
  };
}

export async function synthesizePrep(
  config: AppConfig,
  prep: CallPrep,
  fetchImpl: typeof fetch = fetch,
): Promise<CallPrep> {
  if (!config.voiceEnabled || !config.apiKey) return prep;
  const response = await fetchImpl(`${config.baseUrl}/tts`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      text: prep.brief.slice(0, 2000),
      voice_id: config.voiceId || "eve",
      language: "en",
    }),
  });
  if (!response.ok) {
    return { ...prep, live: false, note: `Voice request failed (${response.status}). The text brief is still usable.` };
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  return {
    ...prep,
    live: true,
    audioPath: null,
    note: `Received ${bytes.length} audio bytes from /v1/tts. Audio is not stored in the repo.`,
  };
}
