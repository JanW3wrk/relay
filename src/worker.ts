import type { Db } from "./db/client.js";
import { dueJobs, finishJob, insertAudit } from "./db/repo.js";

export interface JobHandler {
  (kind: string, payload: unknown): Promise<void>;
}

export async function tickJobs(db: Db, now: string, handle: JobHandler): Promise<number> {
  const jobs = await dueJobs(db, now);
  let done = 0;
  for (const job of jobs) {
    let payload: unknown = {};
    try {
      payload = JSON.parse(job.payload);
      await handle(job.kind, payload);
      await finishJob(db, job.id, "done", null);
      done += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Job failed.";
      const again = job.attempts + 1 < 3;
      const next = new Date(Date.parse(now) + 5 * 60 * 1000).toISOString();
      await finishJob(db, job.id, again ? "pending" : "failed", message, again ? next : undefined);
      await insertAudit(db, "system", `Job ${job.kind} ${again ? "will retry" : "failed"}: ${message}`, now);
    }
  }
  return done;
}
