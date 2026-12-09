# Security and guardrails

## Workspaces

Each org has owner, admin, rep, and viewer roles. Viewers can read and export. Reps can approve and send. Admins and owners change policy. The demo org is Vellum Row. The inbox "Acting as" picker sends `x-relay-actor`. A missing or unknown actor is treated as a viewer and cannot approve. There is no per-user login yet, so a logged-in admin can still pick any role in the UI. The API key prefix `relay_demo_public` is a placeholder that only authenticates `GET /api/v1/*` while the server is in demo mode. Set `RELAY_API_KEY` for any other mode.

## Signals page

Demo / not wired yet. The cards on the Signals page are a hard-coded fictional set, even when `GROK_MODE=live`. Live `x_search` and `web_search` run in the lead finder, not on this page. The `@example_*_demo` handles in the citations are fictional.

## SSO

Demo / not wired yet. `oidcAuthorizeUrl` builds an authorize URL when `OIDC_ISSUER`, `OIDC_CLIENT_ID`, and `OIDC_CLIENT_SECRET` are set, and `roleFromClaims` / `roleFromSaml` map a role claim onto the four roles. Nothing in the server opens that URL or exchanges a code. Unknown claims become viewer. This is not a certified identity provider.

## CRM, audit CSV, retention, send limit

Demo / not wired yet. HubSpot and Salesforce clients refuse to push without a token, and no route calls them. `exportAuditCsv` and `redactPii` exist as helpers and are covered by tests; nothing exports from the dashboard. Retention days and the daily send limit are fields on the org and are shown on the Team page; nothing enforces them.

## Unsubscribe header (wired)

- Suppression and unsubscribe stop further pitches, including in auto mode.
- Approval policy defaults to a human.
- `List-Unsubscribe` is added to outgoing mail when `UNSUBSCRIBE_MAILTO` is set.

- Demo data is fictional. Domains are `.example`. Do not import a real lead list into a public instance.
- `READ_ONLY_DEMO=1` rejects approve, edit, send, settings, campaign create, and CSV import.
- `ADMIN_PASSWORD` turns on a session cookie for `/api/*`. Health and login stay open. Without a session, `GET /` serves a login shell and embeds no workspace data (no prospects, drafts or replies); the page loads `/api/state` after sign-in. Webhooks use their own shared secret, not the admin cookie.
- If startup fails (xAI error at boot, unreachable `DATABASE_URL`, unreadable config), the fallback server keeps `ADMIN_PASSWORD` and `READ_ONLY_DEMO`. It never drops the password. If the config itself cannot be read and the bind is public with no password, the fallback is read-only, so `/api/run` (paid Grok calls) stays closed.
- Send needs an approved item. `sendQueue` refuses items that are not `approved`, items with no recorded approver or an approver without approve rights, and senders without the send right (a missing or unknown `x-relay-actor` is a viewer). The approver and sender ids are stored on the item and the sender goes in the audit log. Auto-mode items count as approved only while the autoresponder is in auto mode.
- Roles are not a security boundary. The `x-relay-actor` header is set by the client, so anyone with a valid session can name any member, including an owner. Roles guide the UI and keep honest mistakes out of the audit trail. One password means one trust level: everyone who can sign in can do everything.
- Edits, rejects and settings changes check the actor's role the same way. Editing an approved draft resets it to `needs_approval` and clears the approver. `POST /api/settings` reads only `icp`, `mode`, `confidenceFloor` and `rateLimitPerHour`, needs an owner or admin actor, and caps `rateLimitPerHour` at 100.
- Without `ADMIN_PASSWORD`, every `/api/*` route is open. The server refuses to start on a non-loopback `HOST` (such as `0.0.0.0` in the Dockerfile) when any credential is set (Grok, SMTP, IMAP, Google, Smartlead, verifier) unless `ADMIN_PASSWORD` or `READ_ONLY_DEMO=1` is set. A keyless demo can still bind publicly.
- `/api/login` locks a client key for 15 minutes after 5 wrong passwords inside a 15-minute window (HTTP 429). Failures older than the window are forgotten. The key is the socket address unless `TRUST_PROXY=1`, in which case it is the last X-Forwarded-For entry, or Fly-Client-IP when `FLY_APP_NAME` is set (on Fly only; the header is ignored elsewhere). Set `TRUST_PROXY=1` only behind one trusted proxy.
- The session cookie is `HttpOnly` and `SameSite=Lax`. Set `COOKIE_SECURE=1` behind HTTPS to add `Secure`.
- `READ_ONLY_DEMO=1` also rejects both webhook imports (`/api/sources/webhook`, `/api/webhooks/smartlead`), even with the right secret.
- `GET /api/v1/*` needs `Authorization: Bearer <RELAY_API_KEY>`. The placeholder `relay_demo_public` only works in demo mode, even if `RELAY_API_KEY` is set to it.
- Unsubscribe and wrong-person replies are suppressed in code, including when auto mode is on.
- Confidence under the floor is escalated to a person.
- Catch-all verifier results and missing MX records block an active SMTP send.
- Bounce-shaped subjects are not answered.
- Each send has an idempotency key. A second attempt returns the recorded status.
- The hourly rate limit counts real `sent` rows in the outbox. A real SMTP send is refused once `rateLimitPerHour` rows were sent or are in flight (claimed, not yet sent) in the last hour. The check and the claim run as one step, so parallel sends cannot pass it together. A second send of the same item while the first is running gets HTTP 409. Simulated sends do not count.
- Secrets belong in the environment. `.env` is gitignored. `.env.example` has empty values.
- Grok Voice audio is not written into the repository. The text call-prep brief is what the demo returns.
