# Changelog

## Unreleased

- README top: one-line pitch, a narrated 87 second walkthrough, a read-only demo link, a wired and not wired list, and the facts that hold today.
- `scripts/build-demo-site.ts` builds a static, read-only snapshot of the demo UI. A GitHub Actions workflow publishes it to GitHub Pages. The page has no server behind it, and every write gets the same 403 the read-only server returns.

## 1.1.0 (2026-12-09)

Security and honesty fixes for the 1.1.0 release.

- Editing an approved draft resets it to `needs_approval` and clears the approver. Items saved as approved before approvals were recorded move back to `needs_approval` on boot.
- `POST /api/settings` reads four whitelisted fields, needs an owner or admin actor, and caps the hourly limit at 100. Reject and edit check the actor's role.
- Parallel sends can no longer pass the hourly limit, and a second send of the same item returns 409 instead of 500. The in-memory send counter is gone from the UI.
- `x-relay-actor` is client-set, so roles guide the UI and are not a security boundary (see docs/security.md).
- `GET /` no longer embeds the workspace when `ADMIN_PASSWORD` is set. Without a session it serves a login shell, and the page loads `/api/state` after sign-in.
- A failed startup no longer turns the password off. The fallback keeps `ADMIN_PASSWORD` and `READ_ONLY_DEMO`, and a public bind with no password and an unreadable config is read-only, so `/api/run` stays closed.
- `sendQueue` now refuses items that are not approved, items without a recorded approver of a role that can approve, and senders without the send right. It records the approver and the sender.
- The hourly send limit now counts real `sent` rows in the outbox before a real SMTP send.
- Upgraded `nodemailer` to 10.6.5 and `vitest` to 5.1.2 (dev only). `npm audit` reports no vulnerabilities.
- `railway.json` starts the app read-only unless `READ_ONLY_DEMO` is set. `docker-compose.yml` publishes the port on `127.0.0.1` only.
- Docs and the Settings page no longer call Gmail, Google Calendar, Cal.com, Calendly or Smartlead campaign push "ready". They are labelled not wired yet. The "grok-4.7, 500k context" claim is removed, and the default model id is marked unverified.
- Credit: built by Jan Woszczak with AI coding agents, including Grok Bot. The README has a short project history.
- Workspaces with owner, admin, rep, and viewer roles. The inbox "Acting as" picker sends `x-relay-actor`. A missing or unknown actor is treated as a viewer and cannot approve.
- Decision audit records with demo call ids (live ids not wired yet) and evidence on the dashboard. CSV export, PII redaction, retention days and the daily send limit are helpers only (demo / not wired yet).
- Signals page with citations. Cards are a hard-coded demo set, even in live mode. The live finder is what calls `x_search` and `web_search`. Analytics by intent, rep and campaign comes from the workspace data, but the by-rep split is a fixed demo assignment (every reply goes to the demo owner).
- Public `GET /api/v1/signals` and `GET /api/v1/audit` plus `openapi.yaml`. Bearer `RELAY_API_KEY` alone is enough (the demo placeholder only works in demo mode).
- HubSpot and Salesforce client stubs (demo / not wired yet; they stay off without a token, and nothing calls them).
- OIDC authorize URL and SAML role mapping helpers (demo / not wired yet; nothing opens the authorize URL).

## 1.0.0

- Lead finder with Grok web search and X search, company scoring, buyer selection, enrichment, suppression, and a campaign queue.
- Autoresponder with approval by default, per-category rules, follow-up jobs, rate limits (the hourly limit counted simulated approvals only until 1.1.0), and a persisted audit log.
- SQLite by default and Postgres when `DATABASE_URL` is a postgres URL. SQL migrations on boot.
- Opt-in SMTP send, IMAP polling, a Smartlead reply webhook, and a generic email verifier. MX and catch-all checks block active sends. Gmail, Google Calendar, Cal.com, Calendly and Smartlead push had client code or helpers only (not wired yet).
- Dashboard auth when `ADMIN_PASSWORD` is set. Read-only demo mode for a public URL.
- Worker process for due follow-ups and IMAP polling. Idempotent outbox.
- Eval harness for the fictional reply set, with latency and an explicit empty token cost offline.
- Grok Voice call-prep brief, with optional `POST /v1/tts` behind `XAI_VOICE=1`.
- Docker Compose, Railway, Fly, and Render config.
