# Contributing to Relay

Relay is an open-source SDR built on Grok. Issues and pull requests are welcome.

## Local setup

Node 20 or newer.

```bash
npm install
npm test
npm run demo
npm start
```

`npm run demo` must stay offline. Do not add a test that calls `api.x.ai`.

## What to keep true

- Fictional people, companies, and `*.example` mailboxes only. Do not commit real leads, inboxes, or credentials.
- Demo mode replays scripts in `src/demo/scripts.ts` and `src/finder/scripts.ts`. If you change a prompt or a schema, update the script and the tests together.
- Live mode is the same code path with `XAI_API_KEY`. Structured outputs use `text.format` on `POST /v1/responses`. Function tools are strict. `web_search` and `x_search` are server-side tools.
- Adapters for Smartlead, Gmail, IMAP, Google Calendar, and contact enrichment stay unwired until a pull request includes a real implementation and tests that do not need secrets.
- Copy in the product, the README, and issue text does not use an em dash. `npm test` checks this.

## Pull requests

Describe what a reviewer can run. Include `npm test` and, if you touched the dashboard, a note about what you clicked.
