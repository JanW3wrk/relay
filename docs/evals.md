# Evals

`npm run eval` scores the fictional reply desk against `src/evals/set.ts`.

The seven inbox replies are the fixture set. Demo mode replays the recorded `classify_reply` tool calls and reports accuracy, plus latency for the local workspace, finder, and triage stages. Token counts stay empty on purpose: this run does not call the API, and the report does not invent a cost.

There is no live scoring path yet. The label set also has a few rows marked held out, and nothing scores them today: `npm run eval` scores only the seven fixture replies.

A miss exits non-zero, so CI fails if a fixture label drifts.
