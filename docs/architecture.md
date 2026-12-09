# Architecture

Relay is one Node process for the dashboard and one worker process for due jobs. Both talk to the same database.

```mermaid
flowchart LR
  Browser --> App
  App --> DB[(SQLite or Postgres)]
  Worker --> DB
  App --> Grok["Grok Responses API"]
  Worker --> Mail[SMTP]
  Worker --> Imap[IMAP]
```

## Request path

`src/boot.ts` opens the database, runs `migrations/`, and seeds a workspace the first time. The seed is the demo pipeline: researcher, writer, triage, closer, lead finder, and the autoresponder queue.

`src/server.ts` serves the dashboard and the JSON API. Mutations go through `src/actions.ts`, which updates the in-memory workspace and writes the snapshot, the outbox, and the audit log.

`src/worker.ts` claims due rows from `jobs`. Follow-ups are enqueued when a lead has no reply. IMAP polling runs only when `IMAP_HOST` is set.

## Grok

Every model call goes through `src/grok/client.ts`.

- Demo mode replays `src/demo/scripts.ts` and `src/finder/scripts.ts`. Tool handlers still run, so a `hold_slot` really holds the demo slot.
- Live mode posts to `{XAI_BASE_URL}/responses` with the model in `XAI_MODEL` (default id `grok-4.7`, a placeholder that is not verified).
- Function tools use the Responses API shape: `{ type: "function", name, description, parameters, strict: true }`.
- Structured results use `text.format` with `json_schema`.
- `web_search` and `x_search` are server-side tools. The client records `web_search_call` items and does not try to execute them locally.

## Data

The dashboard snapshot is JSON in `snapshots`. Campaigns, the outbox, jobs, sessions, imports, and the audit log are tables. Sends use a unique `idempotency_key`, so a retry does not send twice.
