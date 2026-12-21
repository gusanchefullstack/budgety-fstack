import "server-only";
import { sql } from "drizzle-orm";
import type { Database } from "@/lib/data/db";
import { agentBatch, agentLog, agentResult } from "@/db/schema";
import { PRUNE_CHUNK, PRUNE_MAX_CHUNKS, retentionCutoffs } from "@/lib/domain/retention";

export type PruneSummary = { logs: number; results: number; batches: number };

// Deletes one chunk at a time until a chunk comes back short (or the per-run limit): the rest waits for
// tomorrow's run.
async function inChunks(run: () => Promise<number>): Promise<number> {
  let total = 0;
  for (let i = 0; i < PRUNE_MAX_CHUNKS; i++) {
    const n = await run();
    total += n;
    if (n < PRUNE_CHUNK) break;
  }
  return total;
}

const count = (result: { rowCount?: number | null } | unknown[]): number =>
  Array.isArray(result) ? result.length : (result.rowCount ?? 0);

// D-146: the daily job's clean-up of AI records past their retention (architecture § 4.2).
export async function pruneAiRecords(db: Database, now: Date): Promise<PruneSummary> {
  const cut = retentionCutoffs(now);
  const logs = await inChunks(async () =>
    count(
      await db.execute(sql`delete from ${agentLog} where id in (
        select id from ${agentLog} where created_at < ${cut.logs.toISOString()} limit ${PRUNE_CHUNK})`),
    ),
  );
  // A budget's latest result per agent stays, however old: the Analyzer, Forecast and Advisor pages show it.
  const results = await inChunks(async () =>
    count(
      await db.execute(sql`delete from ${agentResult} where id in (
        select r.id from ${agentResult} r
        where r.created_at < ${cut.results.toISOString()}
          and exists (select 1 from ${agentResult} n
                      where n.user_id = r.user_id and n.budget_id = r.budget_id and n.agent = r.agent
                        and (n.created_at, n.id) > (r.created_at, r.id))
        limit ${PRUNE_CHUNK})`),
    ),
  );
  // Collected (or failed) weekly batches keep copies of budget figures; one still waiting is never touched.
  const batches = await inChunks(async () =>
    count(
      await db.execute(sql`delete from ${agentBatch} where id in (
        select id from ${agentBatch} where status <> 'submitted' and submitted_at < ${cut.logs.toISOString()}
        limit ${PRUNE_CHUNK})`),
    ),
  );
  return { logs, results, batches };
}
