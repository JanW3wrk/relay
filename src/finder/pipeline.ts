import type { GrokClient } from "../grok/client.js";
import type { ToolTrace } from "../types.js";
import {
  CORPUS_HITS,
  CSV_TEXT,
  DEFAULT_ICP,
  SCORE_FLOOR,
  type CorpusHit,
} from "./corpus.js";
import { createDemoEnricher, createUnconfiguredEnricher, type ContactAdapter } from "./enrich.js";
import {
  campaignSchema,
  companyListSchema,
  companyScoreSchema,
  parseCampaign,
  parseCompanyList,
  parsePeople,
  parseScores,
  peopleSchema,
} from "./schema.js";
import type { FinderItem, FinderRun, FinderStage, QualifiedLead, SuppressionEntry } from "./types.js";

const SOURCE_LABEL: Record<CorpusHit["sourceId"], string> = {
  web: "Web search",
  x: "X search",
  funding: "Funding news",
  conference: "Conference exhibitors",
  sponsorship: "Sponsorship footprint",
  csv: "CSV import",
};

interface Hit {
  sourceId: CorpusHit["sourceId"];
  name: string;
  domain: string;
  evidence: string;
  sourceUrl: string;
}

interface Company {
  name: string;
  domain: string;
  sources: CorpusHit["sourceId"][];
  evidence: string[];
}

export async function runFinder(
  client: GrokClient,
  options: { suppression: SuppressionEntry[]; icp?: string },
): Promise<FinderRun> {
  const icp = options.icp?.trim() || DEFAULT_ICP;
  const enricher = client.mode === "demo" ? createDemoEnricher() : createUnconfiguredEnricher();
  const web = await searchWithGrok(client, "finder:web", "web_search", icp);
  const x = await searchWithGrok(client, "finder:x", "x_search", icp);
  const fixture = fixtureHits(client.mode);
  const hits = [...web.hits, ...x.hits, ...fixture];
  const companies = dedupe(hits);

  const sourceStage: FinderStage = {
    id: "source",
    title: "Source",
    summary: `${hits.length} hits from 6 adapters, merged to ${companies.length} companies.`,
    reasoning: [
      "Web search and X search go through Grok. In demo mode the calls are replayed. In live mode Grok runs web_search and x_search on xAI servers.",
      client.mode === "demo"
        ? "Funding news, conference lists, sponsorship footprints, and CSV import read a fictional corpus. No vendor keys."
        : "Funding, conference, sponsorship, and CSV adapters stay unwired in live mode until you connect a feed. Web and X search use Grok.",
      ...mergeNotes(companies),
    ],
    tools: [...web.tools, ...x.tools],
    items: hits.map((hit, index) => ({
      id: `hit-${index}-${hit.domain}`,
      title: hit.name,
      subtitle: `${SOURCE_LABEL[hit.sourceId]} · ${hit.domain}`,
      status: "kept",
      reason: hit.evidence,
    })),
  };

  const scored = await scoreCompanies(client, icp, companies);
  const companyItems: FinderItem[] = companies.map((company) => {
    const score = scored.get(company.domain);
    const kept = (score?.score ?? 0) >= SCORE_FLOOR;
    return {
      id: `co-${company.domain}`,
      title: company.name,
      subtitle: company.domain,
      status: kept ? "kept" : "dropped",
      score: score?.score ?? 0,
      reason: score
        ? `${score.fitSummary} ${score.disqualifiers.join(" ")}`.trim()
        : "The model did not return a score for this domain.",
    };
  });
  const companyStage: FinderStage = {
    id: "companies",
    title: "Sort companies",
    summary: `${companyItems.filter((item) => item.status === "kept").length} of ${companies.length} clear the score floor of ${SCORE_FLOOR}.`,
    reasoning: [
      `Grok scored each company against the ICP. The floor is ${SCORE_FLOOR}.`,
      ...companyItems.map((item) => `${item.title}: ${item.score ?? 0}. ${item.reason}`),
    ],
    tools: [],
    items: companyItems,
  };

  const passing = companies.filter((company) => (scored.get(company.domain)?.score ?? 0) >= SCORE_FLOOR);
  const people = await pickPeople(client, icp, passing);
  const buyers = people.filter((person) => person.roleFit === "buyer");
  const peopleStage: FinderStage = {
    id: "people",
    title: "Sort people",
    summary: `${buyers.length} buyers kept. ${people.length - buyers.length} people are not the buyer.`,
    reasoning: [
      "Person search runs only for companies at or above the score floor.",
      ...companies
        .filter((company) => !passing.includes(company))
        .map((company) => `${company.name} stayed out of person search because the score is under ${SCORE_FLOOR}.`),
      ...people.map((person) => `${person.name}, ${person.title} at ${person.domain}: ${person.roleFit === "buyer" ? "buyer" : "not the buyer"}. ${person.why}`),
    ],
    tools: [],
    items: people.map((person) => ({
      id: `person-${person.domain}-${person.name}`,
      title: person.name,
      subtitle: `${person.title} · ${person.domain}`,
      status: person.roleFit === "buyer" ? "kept" : "dropped",
      reason: person.why,
    })),
  };

  const enriched = [];
  for (const person of buyers) {
    const company = passing.find((item) => item.domain === person.domain);
    const result = await enricher.enrich({ name: person.name, domain: person.domain, title: person.title });
    enriched.push({ person, companyName: company?.name ?? person.domain, result });
  }
  const enrichStage: FinderStage = {
    id: "enrich",
    title: "Enrich",
    summary: enricherSummary(enricher, enriched.length),
    reasoning: enriched.map((row) => `${row.person.name}: ${row.result.note}`),
    tools: [],
    items: enriched.map((row) => ({
      id: `enrich-${row.person.domain}`,
      title: row.result.email || row.person.name,
      subtitle: row.person.domain,
      status: row.result.email ? "kept" : "dropped",
      reason: row.result.note,
    })),
  };

  const suppressed = new Map(options.suppression.map((entry) => [entry.domain, entry.reason]));
  const qualityItems: FinderItem[] = [];
  const qualifiedSeeds = [];
  for (const row of enriched) {
    const reason = suppressed.get(row.person.domain);
    if (!row.result.email) {
      qualityItems.push({
        id: `q-${row.person.domain}`,
        title: row.person.name,
        subtitle: row.person.domain,
        status: "dropped",
        reason: "No verified email. The contact adapter is not configured, and Relay will not invent one.",
      });
      continue;
    }
    if (reason) {
      qualityItems.push({
        id: `q-${row.person.domain}`,
        title: row.person.name,
        subtitle: row.person.domain,
        status: "dropped",
        reason: `Suppressed. ${reason}`,
      });
      continue;
    }
    qualityItems.push({
      id: `q-${row.person.domain}`,
      title: row.person.name,
      subtitle: row.result.email,
      status: "kept",
      score: scored.get(row.person.domain)?.score,
      reason: "Cleared suppression, has a buyer, and has a demo contact.",
    });
    qualifiedSeeds.push(row);
  }
  const qualityStage: FinderStage = {
    id: "quality",
    title: "Quality check",
    summary: `${qualifiedSeeds.length} leads cleared suppression, a buyer, and a contact.`,
    reasoning: [
      "Duplicates were merged before scoring. This step drops suppressed domains and missing contacts.",
      ...qualityItems.map((item) => `${item.title}: ${item.reason}`),
    ],
    tools: [],
    items: qualityItems,
  };

  const notes = qualifiedSeeds.length ? await writeCampaign(client, icp, qualifiedSeeds.map((row) => row.person.domain)) : [];
  const noteByDomain = new Map(notes.map((note) => [note.domain, note]));
  const qualified: QualifiedLead[] = qualifiedSeeds.map((row) => {
    const note = noteByDomain.get(row.person.domain);
    const score = scored.get(row.person.domain);
    const company = passing.find((item) => item.domain === row.person.domain);
    return {
      id: `lead-${row.person.domain}`,
      name: row.person.name,
      title: row.person.title,
      company: row.companyName,
      domain: row.person.domain,
      email: row.result.email,
      score: score?.score ?? 0,
      whyFit: note?.whyFit ?? score?.fitSummary ?? "Cleared the ICP score floor.",
      subject: note?.subject ?? `A note for ${row.companyName}`,
      body: note?.body ?? `${row.person.name},\n\nSharing a short note on reply handling.\n\nRowan Keel\nRelay`,
      sources: (company?.sources ?? []).map((source) => SOURCE_LABEL[source]),
    };
  });
  const campaignStage: FinderStage = {
    id: "campaign",
    title: "Campaign",
    summary: `${qualified.length} leads pushed into the outreach queue with a reason for each.`,
    reasoning: qualified.map((lead) => `${lead.name} at ${lead.company}: ${lead.whyFit}`),
    tools: [],
    items: qualified.map((lead) => ({
      id: lead.id,
      title: `${lead.name}, ${lead.company}`,
      subtitle: lead.email,
      status: "queued",
      score: lead.score,
      reason: lead.whyFit,
    })),
  };

  return {
    icp,
    scoreFloor: SCORE_FLOOR,
    sourced: hits.length,
    companies: companies.length,
    qualified,
    stages: [sourceStage, companyStage, peopleStage, enrichStage, qualityStage, campaignStage],
  };
}

function fixtureHits(mode: "demo" | "live"): Hit[] {
  if (mode === "live") return [];
  const rows = CORPUS_HITS.filter(
    (hit) => hit.sourceId !== "web" && hit.sourceId !== "x" && hit.sourceId !== "csv",
  ).map(toHit);
  for (const row of parseCsv(CSV_TEXT)) {
    rows.push({
      sourceId: "csv",
      name: row.company,
      domain: row.domain,
      evidence: row.note,
      sourceUrl: "csv:import",
    });
  }
  return rows;
}

function toHit(hit: CorpusHit): Hit {
  return {
    sourceId: hit.sourceId,
    name: hit.name,
    domain: hit.domain,
    evidence: hit.evidence,
    sourceUrl: hit.sourceUrl,
  };
}

async function searchWithGrok(
  client: GrokClient,
  fixtureKey: "finder:web" | "finder:x",
  tool: "web_search" | "x_search",
  icp: string,
): Promise<{ hits: Hit[]; tools: ToolTrace[] }> {
  const sourceId = tool === "web_search" ? "web" : "x";
  const result = await client.run({
    fixtureKey,
    builtinTools: [tool],
    system: `You are the Source agent on Relay. Call ${tool} once, then return companies that match the ideal customer profile. Use only what the tool returns. Do not invent emails, funding amounts, or headcount. Domains in demo data use .example.`,
    user: `Ideal customer profile: ${icp}`,
    responseSchema: { name: "company_list", schema: companyListSchema },
    executeTool: async (_name, args) => {
      const query = typeof args.query === "string" ? args.query : icp;
      const snippets = CORPUS_HITS.filter((hit) => hit.sourceId === sourceId).map((hit) => ({
        title: hit.name,
        url: hit.sourceUrl,
        snippet: hit.evidence,
      }));
      return {
        query,
        fictional: true,
        note: "Demo corpus. These snippets are invented and use .example domains.",
        snippets,
      };
    },
  });
  const found = parseCompanyList(result.json);
  return {
    tools: result.toolRounds.map((round) => ({ name: round.name, arguments: round.arguments })),
    hits: found.map((company) => ({
      sourceId,
      name: company.name,
      domain: company.domain,
      evidence: company.evidence,
      sourceUrl: company.sourceUrl,
    })),
  };
}

async function scoreCompanies(client: GrokClient, icp: string, companies: Company[]) {
  const result = await client.run({
    fixtureKey: "finder:score",
    system:
      "You are the company sorter on Relay. Score every domain from 0 to 100 against the ICP. Use only the evidence. Do not invent customers or revenue. Respond as company_scores JSON.",
    user: JSON.stringify({
      icp,
      companies: companies.map((company) => ({
        name: company.name,
        domain: company.domain,
        sources: company.sources,
        evidence: company.evidence,
      })),
    }),
    responseSchema: { name: "company_scores", schema: companyScoreSchema },
  });
  return new Map(parseScores(result.json).map((score) => [score.domain, score]));
}

async function pickPeople(client: GrokClient, icp: string, companies: Company[]) {
  if (!companies.length) return [];
  const result = await client.run({
    fixtureKey: "finder:people",
    system:
      "You are the people sorter on Relay. For each company, name the person who would buy a reply-to-call tool, and name an obvious non-buyer when the evidence includes one. role_fit is buyer or not_buyer. Do not invent email addresses.",
    user: JSON.stringify({
      icp,
      companies: companies.map((company) => ({
        name: company.name,
        domain: company.domain,
        evidence: company.evidence,
      })),
    }),
    responseSchema: { name: "people", schema: peopleSchema },
  });
  const allowed = new Set(companies.map((company) => company.domain));
  return parsePeople(result.json).filter((person) => allowed.has(person.domain));
}

async function writeCampaign(client: GrokClient, icp: string, domains: string[]) {
  const result = await client.run({
    fixtureKey: "finder:campaign",
    system:
      "You are the Writer on Relay. For each qualified domain, write one plain-text first-touch email and a why_fit sentence. Sign off as Rowan Keel, Relay. Do not propose calendar times. Do not use an em dash. Do not invent private data.",
    user: JSON.stringify({ icp, domains }),
    responseSchema: { name: "campaign_notes", schema: campaignSchema },
  });
  const allowed = new Set(domains);
  return parseCampaign(result.json).filter((note) => allowed.has(note.domain));
}

function dedupe(hits: Hit[]): Company[] {
  const map = new Map<string, Company>();
  for (const hit of hits) {
    const existing = map.get(hit.domain);
    if (existing) {
      if (!existing.sources.includes(hit.sourceId)) existing.sources.push(hit.sourceId);
      existing.evidence.push(hit.evidence);
    } else {
      map.set(hit.domain, {
        name: hit.name,
        domain: hit.domain,
        sources: [hit.sourceId],
        evidence: [hit.evidence],
      });
    }
  }
  return [...map.values()];
}

function mergeNotes(companies: Company[]): string[] {
  return companies
    .filter((company) => company.sources.length > 1)
    .map(
      (company) =>
        `${company.name} appeared in ${company.sources.map((source) => SOURCE_LABEL[source]).join(" and ")}. Kept one company and both sources.`,
    );
}

function enricherSummary(adapter: ContactAdapter, count: number): string {
  return adapter.id === "demo-enrich"
    ? `${count} buyers checked locally. Addresses use .example. No vendor key was read.`
    : `${count} buyers reached the enrich step. The contact adapter is a stub, so no email was guessed.`;
}

export function parseCsv(text: string): { company: string; domain: string; note: string }[] {
  const lines = text.trim().split(/\n/).slice(1);
  return lines
    .map((line) => line.split(","))
    .filter((cells) => cells.length >= 2 && cells[1]?.includes("."))
    .map((cells) => ({
      company: cells[0] ?? "",
      domain: cells[1] ?? "",
      note: cells.slice(2).join(","),
    }));
}

export const DEMO_CSV = CSV_TEXT;
