import { createApp } from "./boot.js";
import { resolveConfig } from "./config.js";
import { formatEvalReport, runOfflineEval } from "./evals/run.js";
import { formatWorkspaceReport } from "./report.js";
import { startServer } from "./server.js";
import { tickJobs } from "./worker.js";
import { insertAudit } from "./db/repo.js";
import { isBounceMessage } from "./ops/bounce.js";
import { pollImap } from "./adapters/transport.js";
import { runDemoWorkspace, runWorkspace, createWorkspaceRuntime } from "./workspace.js";

const command = process.argv[2] ?? "demo";

if (command === "demo") {
  const state = await runDemoWorkspace();
  console.log(formatWorkspaceReport(state));
} else if (command === "serve") {
  const config = resolveConfig();
  const server = await startServer({ port: config.port, host: config.host });
  const metrics = server.state.metrics;
  console.log(`Relay  ${server.state.mode} mode  model ${server.state.model}`);
  console.log(
    `${metrics.leadsFound} qualified leads. ${metrics.replies} replies. ${metrics.callsBooked} call booked.`,
  );
  console.log(`UI  ${server.url}`);
  console.log(
    config.mode === "demo"
      ? "Demo mode. Set XAI_API_KEY and restart for live Grok."
      : `Live mode, model ${config.model}.`,
  );
} else if (command === "live") {
  const state = await runWorkspace(createWorkspaceRuntime());
  console.log(formatWorkspaceReport(state));
} else if (command === "worker") {
  const app = await createApp();
  console.log(`Relay worker  ${app.db.dialect}  every ${app.config.workerIntervalMs} ms`);
  const run = () =>
    tickJobs(app.db, new Date().toISOString(), async (kind, payload) => {
      if (kind === "follow_up") {
        const itemId = payload && typeof payload === "object" && "itemId" in payload ? String(payload.itemId) : "unknown";
        await insertAudit(app.db, "system", `Follow-up ${itemId} is due. A reply cancels the cadence.`);
        return;
      }
      if (kind === "imap_poll" && app.config.imap) {
        const messages = await pollImap(app.config.imap);
        for (const message of messages) {
          if (isBounceMessage(message.subject, message.body)) {
            await insertAudit(app.db, "system", `Bounce from ${message.from}. Further sends to that thread are suppressed.`);
          }
        }
      }
    });
  await run();
  setInterval(() => void run(), app.config.workerIntervalMs);
} else if (command === "eval") {
  const report = await runOfflineEval();
  console.log(formatEvalReport(report));
  if (report.misses.length) process.exit(1);
} else if (command === "help" || command === "--help") {
  console.log("Usage: relay demo | serve | worker | eval | live");
  console.log("demo    Replay recorded Grok turns. No key, no network.");
  console.log("serve   Dashboard. SQLite by default. Postgres if DATABASE_URL is postgres.");
  console.log("worker  Due follow-ups and IMAP polling.");
  console.log("eval    Classification accuracy on the fictional labeled set.");
  console.log("live    Require a key and call the Grok API.");
} else {
  console.error(`Unknown command "${command}".`);
  console.error("Usage: relay demo | serve | live");
  process.exit(1);
}
