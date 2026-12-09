# Adapters

Nothing here sends mail or books a meeting until the matching environment variables are set. See `.env.example`.

Only SMTP sends mail today. Rows marked **Not wired yet** have client code or helpers, but no route, worker or action calls them, so setting their env vars changes nothing.

| Adapter | Env | What it does |
| --- | --- | --- |
| SMTP | `SMTP_HOST`, `SMTP_FROM` | Sends a plain-text RFC 822 message with `Message-ID`, `In-Reply-To`, `References`, and `List-Unsubscribe` when `UNSUBSCRIBE_MAILTO` is set. |
| IMAP | `IMAP_HOST`, `IMAP_USER` | Polls INBOX. Bounce-shaped messages are recorded and not answered. |
| Gmail | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN` | **Not wired yet.** Nothing calls it. The client code refreshes an access token and posts a base64url raw message to `users.messages.send`. |
| Smartlead | `SMARTLEAD_API_KEY`, `SMARTLEAD_CAMPAIGN_ID` | Reply webhook only: `POST /api/webhooks/smartlead` checks the shared secret and imports the reply. **Campaign push is not wired yet.** `pushSmartleadLeads` exists, and nothing calls it. |
| Google Calendar | same Google OAuth client | **Not wired yet.** Nothing calls it. The client code runs `freeBusy`, then `events.insert` with `conferenceDataVersion=1` so Calendar can attach a Meet link. |
| Cal.com / Calendly | `CALCOM_BOOKING_URL`, `CALENDLY_BOOKING_URL` | **Not wired yet.** A helper builds a link line, and nothing appends it to booking copy. |
| Verifier | `VERIFIER_URL` | `POST { "email" }`. A `catch_all: true` result is not eligible for an active send. MX lookup runs even when the verifier URL is empty. `.example` domains have no MX and are never treated as deliverable. |
| CSV | upload in the API | `POST /api/sources/csv` with `name,domain,email,note`. |
| Webhook source | `WEBHOOK_SOURCE_SECRET` | `POST /api/sources/webhook` with header `x-relay-secret`. |

Demo mode does not call these clients. A simulated send is written to the outbox so the audit log shows the decision.
