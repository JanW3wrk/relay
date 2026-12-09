export interface CrmLead {
  email: string;
  name: string;
  company: string;
}

export interface CrmPush {
  ok: boolean;
  provider: "hubspot" | "salesforce";
  detail: string;
}

export async function pushHubspot(token: string, lead: CrmLead, fetchImpl: typeof fetch = fetch): Promise<CrmPush> {
  if (!token) return { ok: false, provider: "hubspot", detail: "HUBSPOT_TOKEN is not set." };
  const response = await fetchImpl("https://api.hubapi.com/crm/v3/objects/contacts", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ properties: { email: lead.email, firstname: lead.name, company: lead.company } }),
  });
  return { ok: response.ok, provider: "hubspot", detail: response.ok ? "Contact upsert requested." : `HubSpot returned ${response.status}.` };
}

export async function pushSalesforce(token: string, instanceUrl: string, lead: CrmLead, fetchImpl: typeof fetch = fetch): Promise<CrmPush> {
  if (!token || !instanceUrl) return { ok: false, provider: "salesforce", detail: "SALESFORCE_TOKEN or SALESFORCE_INSTANCE_URL is not set." };
  const response = await fetchImpl(`${instanceUrl.replace(/\/$/, "")}/services/data/v60.0/sobjects/Lead`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ Email: lead.email, LastName: lead.name, Company: lead.company }),
  });
  return { ok: response.ok, provider: "salesforce", detail: response.ok ? "Lead create requested." : `Salesforce returned ${response.status}.` };
}
