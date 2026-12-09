import { secretsMatch } from "../ops/secret.js";
export interface SmartleadLead {
  email: string;
  firstName: string;
  companyName: string;
}

export async function pushSmartleadLeads(
  options: { apiKey: string; campaignId: string; leads: SmartleadLead[]; fetchImpl?: typeof fetch },
): Promise<{ uploaded: number }> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const response = await fetchImpl(
    `https://server.smartlead.ai/api/v1/campaigns/${encodeURIComponent(options.campaignId)}/leads?api_key=${encodeURIComponent(options.apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        lead_list: options.leads.map((lead) => ({
          email: lead.email,
          first_name: lead.firstName,
          company_name: lead.companyName,
        })),
      }),
    },
  );
  if (!response.ok) throw new Error(`Smartlead push failed (${response.status}).`);
  return { uploaded: options.leads.length };
}

export interface SmartleadReply {
  from: string;
  subject: string;
  body: string;
  campaignId: string;
}

export function parseSmartleadWebhook(body: unknown, secret: string, headerSecret: string | undefined): SmartleadReply {
  if (!secretsMatch(secret, headerSecret)) {
    throw new Error("Smartlead webhook secret did not match.");
  }
  if (!body || typeof body !== "object") throw new Error("Smartlead webhook body was empty.");
  const record = body as Record<string, unknown>;
  const from = String(record.from_email ?? record.from ?? "");
  const subject = String(record.subject ?? "");
  const text = String(record.reply_body ?? record.body ?? "");
  if (!from || !text) throw new Error("Smartlead webhook was missing a reply.");
  return {
    from,
    subject,
    body: text,
    campaignId: String(record.campaign_id ?? ""),
  };
}
