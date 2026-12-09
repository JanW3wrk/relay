import type { ScriptedTurn } from "../grok/scripted.js";
import {
  CAMPAIGN_NOTES,
  COMPANY_SCORES,
  CORPUS_HITS,
  DEFAULT_ICP,
  PEOPLE,
} from "./corpus.js";

function message(value: unknown): ScriptedTurn {
  return { kind: "message", content: JSON.stringify(value) };
}

function companiesFor(sourceId: "web" | "x") {
  return CORPUS_HITS.filter((hit) => hit.sourceId === sourceId).map((hit) => ({
    name: hit.name,
    domain: hit.domain,
    evidence: hit.evidence,
    source_url: hit.sourceUrl,
  }));
}

export const WEB_QUERY = DEFAULT_ICP;
export const X_QUERY = "sponsor YouTube creators Series A";

export const finderScripts: Record<string, ScriptedTurn[]> = {
  "finder:web": [
    { kind: "tool_calls", calls: [{ name: "web_search", arguments: { query: WEB_QUERY } }] },
    message({ companies: companiesFor("web") }),
  ],
  "finder:x": [
    { kind: "tool_calls", calls: [{ name: "x_search", arguments: { query: X_QUERY } }] },
    message({ companies: companiesFor("x") }),
  ],
  "finder:score": [message({ companies: COMPANY_SCORES })],
  "finder:people": [
    message({
      people: PEOPLE.map((person) => ({
        domain: person.domain,
        name: person.name,
        title: person.title,
        role_fit: person.role_fit,
        why: person.why,
      })),
    }),
  ],
  "finder:campaign": [
    message({
      leads: CAMPAIGN_NOTES.map((note) => ({
        domain: note.domain,
        subject: note.subject,
        body: note.body,
        why_fit: note.why_fit,
      })),
    }),
  ],
};
