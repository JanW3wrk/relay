# Relay

[![test](https://github.com/JanW3wrk/relay/actions/workflows/ci.yml/badge.svg)](https://github.com/JanW3wrk/relay/actions/workflows/ci.yml)
[![Built on Grok](https://img.shields.io/badge/Built%20on-Grok-111111)](https://docs.x.ai/developers/models)

**An approval-gated outbound SDR built on Grok. It finds companies with `web_search` and `x_search`, writes the first note, and nothing is sent until a person approves it.**

[![Watch the 87 second narrated walkthrough](docs/relay-demo-poster.png)](docs/relay-demo-narrated.mp4)

- **Live demo (read-only):** https://janw3wrk.github.io/relay/ (a static snapshot of the dashboard with fictional data: no server, no keys, and nothing can be sent or changed).
- **Narrated walkthrough (87 seconds):** [docs/relay-demo-narrated.mp4](docs/relay-demo-narrated.mp4), also attached to the [v1.1.0 release](https://github.com/JanW3wrk/relay/releases/tag/v1.1.0). Real screen footage of Relay running locally in demo mode.
- **Run it yourself:** `npm install && npm run demo && npm start`, then open http://127.0.0.1:4173. No key needed.

| Wired | Not wired yet |
| --- | --- |
| Lead finder: Grok `web_search` and `x_search` tool calls, scoring, buyer pick, suppression, queue | Gmail send (a client exists, nothing calls it) |
| Reply desk: strict tool calls to classify a reply, draft the answer, and hold a slot | Google Calendar, Cal.com and Calendly (held slots use the built-in demo calendar) |
| Approval inbox: edit, approve, reject, audit log, hourly send limit, do-not-contact list | Smartlead campaign push (reply webhook only) |
| SMTP send of approved drafts, IMAP bounce detection, Smartlead and source reply webhooks, CSV import | The Signals page is a hard-coded demo fixture |
| SQLite or Postgres, worker, Docker, Railway, Fly, Render configs | SSO (OIDC and SAML), HubSpot and Salesforce, retention days, daily send limit |

What is true today:

- 71 tests pass (`npm test`), and CI is green.
- `npm audit` reports 0 vulnerabilities.
- Sends are approval-gated: the default is human approval, auto mode is opt-in per category, and unsubscribes are never pitched again.
- Demo mode uses fictional data and replays recorded Grok turns. Live mode runs the same code with `XAI_API_KEY`, but this repo claims no usage numbers and no live API measurements.

![Demo walkthrough](docs/relay-demo.gif)

![Signals page, a demo fixture with citations](docs/relay-signals.png)

## Built on Grok

- Grok tool calling for research, classification, and booking
- JSON schema structured outputs for briefs, emails, scores, and call notes
- Server-side `web_search` and `x_search` in the lead finder (the Signals page is still a demo fixture)
- Optional Grok Voice call-prep via `POST /v1/tts` when `XAI_VOICE=1`

## Feature list

- Lead finder: source, score, pick the buyer, enrich, suppress, queue
- Reply desk: classify, draft, hold a slot
- Approval inbox with edit and send, cadence, rate limit, audit log
- Live mail: SMTP delivers approved drafts with `Message-ID`, `In-Reply-To` and `List-Unsubscribe`. Every send is idempotent, checked with MX and catch-all lookups, and capped per hour from real outbox rows.
- Replies in: the Smartlead and source webhooks import replies, a CSV import adds leads, and IMAP polling detects bounces so they are never answered.
- Not wired yet: Gmail send, Google Calendar, Cal.com and Calendly links, Smartlead campaign push (clients or helpers exist, nothing calls them)
- SQLite or Postgres, worker, Docker, Railway, Fly, Render
- Read-only demo mode with fictional data and no keys
- Workspaces with owner, admin, rep and viewer roles. Approve checks the `x-relay-actor` header the inbox picker sends; a missing or unknown actor counts as a viewer. It is a client-set header, not a security boundary.
- Demo / not wired yet: the Signals page (hard-coded cards, even in live mode), OIDC/SAML helpers, HubSpot/Salesforce clients, audit CSV export and PII redaction, retention days and the daily send limit (see [docs/security.md](docs/security.md))

## Overview

See [docs/architecture.md](docs/architecture.md). Adapters: [docs/adapters.md](docs/adapters.md). Self-hosting: [docs/self-hosting.md](docs/self-hosting.md). Guardrails: [docs/security.md](docs/security.md). Evals: [docs/evals.md](docs/evals.md). Notes for the API: [docs/feedback-for-xai.md](docs/feedback-for-xai.md).

Give it an ideal customer profile in plain English. Relay searches, scores companies, picks the buyer, checks the contact, and drops anyone on a suppression list. When a reply arrives, it classifies the note, drafts the response, and holds a time on the calendar. A person approves the send. Auto mode is opt-in, per category, and still refuses to pitch someone who asked to be removed.

![Relay overview: funnel, qualified leads, and the approval queue](docs/relay-overview.png)

## What it does

**Lead finder.** Six stages, each with a written reason:

1. **Source.** Web search and X search run as Grok tools. Funding news, conference exhibitor lists, sponsorship footprints, and CSV import are pluggable adapters.
2. **Sort companies.** Grok scores every company against the ICP.
3. **Sort people.** Grok names the buyer and drops the person who is not.
4. **Enrich.** A contact adapter checks the address. The demo builds a `.example` mailbox and calls no vendor. Live mode will not invent an email.
5. **Quality check.** Duplicates collapse to one company. Suppressed domains and missing contacts drop out.
6. **Campaign.** Qualified leads enter the outreach queue with a why-they-fit line and a first-touch draft.

**Reply desk.** The same Grok loop as before: research a prospect, write the email, classify the reply (`interested`, `question`, `objection`, `not now`, `unsubscribe`, `out of office`, `wrong person`), draft the response, and book a slot when the reply is interested.

**Autoresponder.** A simulator inbox watches those replies. The default is human approval. Per-category rules can auto-send, wait, suppress, or escalate. Follow-ups bump after 2 days and again after 3, and stop when a reply arrives. Guardrails: an approval queue, a do-not-contact list, an hourly send limit (real SMTP sends are capped by counting sent and in-flight rows in the outbox), and an audit log. Approved drafts are sent over SMTP when it is configured. IMAP polling detects bounces, and the Smartlead and source webhooks import replies. Gmail send is not wired yet.

Every person, company, channel, and mailbox in the sample is invented. Domains use `.example`.

![Lead finder: ICP, source hits, and the reason each company was kept or dropped](docs/relay-finder.png)

![Inbox: approve, edit, or send a draft](docs/relay-inbox.png)

![Booked call](docs/relay-calls.png)

![Settings: rules, suppression, and which adapters are connected](docs/relay-settings.png)

Walkthrough, about 40 seconds: [docs/relay-walkthrough.mp4](docs/relay-walkthrough.mp4)

## Why Grok

A generic model can draft an email from a paragraph you paste in. Relay needs a model that can look. The Signals page shows how a sponsor mention, a hiring post, or a launch note becomes a decision with a citation next to it. Today those cards are a fixed demo set, even in live mode. The live finder (not the Signals page) is what actually asks Grok for `x_search` and `web_search`. Classification and booking are strict tool calls, not parsed prose. The whole reply thread goes into one request. Call prep can be spoken with `POST /v1/tts` when `XAI_VOICE=1`.

Demo mode replays those tools on fictional posts. Live mode is the same code with `XAI_API_KEY` for the finder and the reply desk. Token totals stay empty until a live usage field comes back. See [docs/feedback-for-xai.md](docs/feedback-for-xai.md).

Relay is a short chain of tool calls, which is what the Grok model you configure is for.

- **Tool calling.** Triage must call `classify_reply`. The closer must call `list_open_slots` and then `hold_slot`. Arguments are schema-constrained. xAI treats function arguments as strict. See [function calling](https://docs.x.ai/developers/tools/function-calling).
- **Live search.** Lead discovery asks Grok to call [`web_search`](https://docs.x.ai/developers/tools/web-search) and [`x_search`](https://docs.x.ai/developers/tools/x-search). Those tools run on xAI servers. Demo mode replays the same calls against a fictional corpus so the project runs with no key.
- **Structured outputs.** Scores, people, emails, and booking notes come back as JSON schema on `text.format`. The pipeline does not scrape prose. See [structured outputs](https://docs.x.ai/developers/model-capabilities/text/structured-outputs).
- **Speed.** One flagship model handles a search, a score, and a booking loop. The default model id is `grok-4.7`. It is a placeholder that has not been checked against xAI's current model list, so confirm the id in the [xAI docs](https://docs.x.ai/developers/models) and set `XAI_MODEL`. Context size is not claimed here.

The client posts to `https://api.x.ai/v1/responses`.

## Architecture

```mermaid
flowchart TB
  subgraph find [Lead finder]
    Source
    Companies[Sort companies]
    People[Sort people]
    Enrich
    Quality[Quality check]
    Campaign
  end
  subgraph desk [Reply desk]
    Researcher
    Writer
    Triage[Reply triage]
    Closer
    Inbox[Autoresponder]
  end
  Grok["Grok at api.x.ai/v1/responses"]
  Source -->|web_search and x_search| Grok
  Companies -->|company_scores| Grok
  People -->|people| Grok
  Campaign -->|campaign_notes| Grok
  Researcher -->|read_prospect_dossier then research_brief| Grok
  Writer -->|outreach_email| Grok
  Triage -->|classify_reply then reply_draft| Grok
  Closer -->|list_open_slots, hold_slot, then booking_reply| Grok
  Quality --> Campaign
  Campaign --> Inbox
  Closer --> Inbox
```

| Path | What it is |
| --- | --- |
| `src/finder` | Sources, scoring, people, enrichment, suppression, campaign push. |
| `src/agents` | Researcher, Writer, Reply Triage, Closer. |
| `src/autoresponder` | Approval rules, cadence, rate limit, audit log. |
| `src/grok` | Live Responses API client, plus the scripted demo client. |
| `src/adapters` | SMTP and IMAP transport, webhook parsers, calendar and contact adapters. |
| `web` | Dashboard: overview, finder, inbox, calls, settings. Light and dark. |

## Quickstart

Node 20 or newer.

```bash
npm install
npm run demo
npm start
```

Open [http://127.0.0.1:4173](http://127.0.0.1:4173).

`npm run demo` always replays recorded Grok turns. It does not read `XAI_API_KEY` and it does not use the network. You should see 8 prospects, 1 booked call, 11 source hits, 3 qualified leads, and an approval queue.

The `relay` command is the same entry point:

```bash
npx relay demo
npx relay serve
npx relay live
```

## Docker

```bash
docker compose up --build
```

The container listens on port 4173 and starts in demo mode. To call Grok, set `XAI_API_KEY` in the environment and set `GROK_MODE=live`. Do not commit the key.

## Demo mode and live mode

| | Demo | Live |
| --- | --- | --- |
| When | `npm run demo`, no key, or `GROK_MODE=demo` | `XAI_API_KEY` is set and `GROK_MODE` is not `demo` |
| Model | Recorded tool calls and JSON | `POST https://api.x.ai/v1/responses` |
| Web and X search | Replayed against a fictional corpus | Grok `web_search` and `x_search` |
| Mail, calendar, enrichment | In-memory. Sends are simulated and nothing is delivered. | SMTP delivers approved mail when `SMTP_HOST` is set. Calendar holds use the built-in calendar. Enrichment never guesses an email. |

```bash
export XAI_API_KEY=your_key
export XAI_MODEL=grok-4.7
npm start
```

`npm run demo` stays offline even if a key is present. Copy `.env.example` for the variable names.

## Dashboard

Overview shows the funnel: sourced, companies, qualified, contacted, replies, calls, and the positive rate. Lead finder shows each stage's reasoning. Inbox is the approval queue, with approve and reject, plus the audit log. Calls lists held slots. Settings shows the ICP, the per-category rules, the suppression list, and which adapters are real. Signals, Analytics and Team are demo pages: the signal cards are hard-coded, the team picker only sends `x-relay-actor` for the role check, and SSO, CRM, retention and the daily send limit are not enforced yet.

The sample campaign is a reply desk that already has answers. The finder campaign is new: three fictional companies queued for a first touch, and one suppressed because the domain was already contacted.

## Tests

```bash
npm test
npm run typecheck
```

The tests cover the seven reply labels, the held slot, suppression and dedupe in the finder, approval versus auto mode, the rate limit, the Responses API body for function tools and `web_search`, and the absence of em dashes in product copy.

## Roadmap

- **Grok Voice** after a call is booked, so a follow-up can be spoken. The [Voice API](https://docs.x.ai/developers/model-capabilities/audio/voice) already covers speech-to-speech, transcription, and text-to-speech.
- **X DMs** as another inbox adapter, next to the simulator, IMAP and the Smartlead webhook.
- **CRM sync** behind the same lead and suppression interfaces, so a qualified company can land in the system you already use.
- **Real outbox and calendar**, still behind `EmailProvider` and `CalendarProvider`, with approval required before a send.
- **Bring your own feed** for funding news, exhibitor lists, and sponsorship data. The adapters are already separate from Grok.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Bug reports and feature requests have templates in `.github/ISSUE_TEMPLATE`.

## License

MIT. Copyright 2026 Jan Woszczak.

Built by Jan Woszczak with AI coding agents, including Grok Bot.

## Project history

Relay comes from outreach technology that BY Influence has worked on and run for a long time. This repository is new only because that work was private until now. This repository was squashed from an earlier private repo into one clean commit. A separate private repository holds more advanced work that is not tested enough to publish yet.
