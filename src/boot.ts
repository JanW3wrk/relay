import { resolveConfig, type AppConfig } from "./config.js";
import { openDatabase, type Db } from "./db/client.js";
import { migrate } from "./db/migrate.js";
import { enqueueJob, insertAudit, listCampaigns, listImports, loadSnapshot, saveSnapshot, upsertCampaign } from "./db/repo.js";
import { buildAnalytics } from "./enterprise/analytics.js";
import { demoOrg } from "./enterprise/model.js";
import { DEMO_SIGNALS, signalDecisions } from "./enterprise/signals.js";
import type { WorkspaceState } from "./workspace.js";
import { createWorkspaceRuntime, runWorkspace } from "./workspace.js";

export interface RelayApp {
  config: AppConfig;
  db: Db;
  state: WorkspaceState;
}

/**
 * Items saved as approved before approvals were recorded have no approver, so they
 * could never be sent. Put them back in the queue for a person to approve again.
 * Returns true when anything changed.
 */
export function migrateLegacyApprovals(state: WorkspaceState): boolean {
  let changed = false;
  for (const item of state.autoresponder?.items ?? []) {
    if (item.status === "approved" && !item.approvedBy) {
      item.status = "needs_approval";
      item.detail = "Approved before approvals were recorded. A person has to approve it again.";
      changed = true;
    }
  }
  return changed;
}

export async function createApp(
  env: NodeJS.ProcessEnv = process.env,
  options?: { forceDemo?: boolean },
): Promise<RelayApp> {
  const config = resolveConfig(env);
  if (options?.forceDemo) {
    config.mode = "demo";
  }
  const db = await openDatabase(config.databaseUrl);
  await migrate(db);
  let state = await loadSnapshot(db);
  if (state && !state.enterprise) {
    state.enterprise = {
      org: demoOrg(),
      signals: DEMO_SIGNALS,
      decisions: signalDecisions(DEMO_SIGNALS),
      analytics: buildAnalytics(state.outreach, state.finder?.qualified.length ?? 0),
    };
    await saveSnapshot(db, state);
  }
  if (state && migrateLegacyApprovals(state)) {
    await saveSnapshot(db, state);
    await insertAudit(db, "system", "Moved items approved before approver tracking back to needs_approval.");
  }
  if (!state) {
    const runtime = createWorkspaceRuntime(env, { forceDemo: options?.forceDemo || config.mode === "demo" });
    runtime.config.readOnly = config.readOnly;
    runtime.config.voiceEnabled = config.voiceEnabled;
    state = await runWorkspace(runtime);
    state.readOnly = config.readOnly;
    state.voiceEnabled = config.voiceEnabled;
    await saveSnapshot(db, state);
    for (const campaign of state.campaigns) {
      await upsertCampaign(db, {
        id: campaign.id,
        name: campaign.name,
        icp: campaign.icp,
        status: "active",
        createdAt: state.generatedAt,
      });
    }
    for (const item of state.autoresponder.items.filter((entry) => entry.status === "scheduled" && entry.scheduledFor)) {
      await enqueueJob(db, {
        kind: "follow_up",
        runAt: item.scheduledFor ?? state.generatedAt,
        payload: { itemId: item.id },
        idempotencyKey: `follow:${item.id}`,
      });
    }
    await insertAudit(db, "system", "Seeded Relay from the demo workspace.", state.generatedAt);
  }
  state.campaigns = (await listCampaigns(db)).map((row) => ({
    id: row.id,
    name: row.name,
    icp: row.icp,
    leads: state?.campaigns.find((campaign) => campaign.id === row.id)?.leads ?? 0,
  }));
  state.imports = (await listImports(db)).map((row) => ({
    id: row.id,
    source: row.source,
    name: row.name,
    domain: row.domain,
    email: row.email ?? "",
    note: row.note,
  }));
  state.readOnly = config.readOnly;
  return { config, db, state };
}
