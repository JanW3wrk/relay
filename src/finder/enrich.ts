export interface EnrichRequest {
  name: string;
  domain: string;
  title: string;
}

export interface EnrichResult {
  email: string;
  status: "demo_checked" | "unconfigured";
  note: string;
}

export interface ContactAdapter {
  readonly id: string;
  readonly label: string;
  enrich(person: EnrichRequest): Promise<EnrichResult>;
}

/** Demo only. Builds a .example address. It does not call a vendor and it does not guess a real mailbox. */
export function createDemoEnricher(): ContactAdapter {
  return {
    id: "demo-enrich",
    label: "Demo contact check",
    async enrich(person) {
      const local = person.name
        .toLowerCase()
        .replace(/[^a-z\s]/g, "")
        .trim()
        .split(/\s+/)
        .join(".");
      return {
        email: `${local}@${person.domain}`,
        status: "demo_checked",
        note: "Built from the name and the .example domain. No enrichment vendor was called.",
      };
    },
  };
}

/** Live mode. Refuses to invent an address when no vendor key exists. */
export function createUnconfiguredEnricher(): ContactAdapter {
  return {
    id: "enrichment-stub",
    label: "Enrichment stub",
    async enrich() {
      return {
        email: "",
        status: "unconfigured",
        note: "No enrichment vendor is configured. Relay will not guess an email address.",
      };
    },
  };
}
