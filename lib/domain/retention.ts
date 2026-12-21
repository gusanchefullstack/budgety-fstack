// Architecture § 4.2 (D-146): how long AI records are kept. agent_logs and finished weekly batches 90 days;
// agent_result 12 months, except each budget's latest result per agent, which the pages show.
export const AI_LOG_DAYS = 90;
export const AI_RESULT_MONTHS = 12;
// Rows deleted per statement, and statements per run, so a large backlog can't hold the daily job up.
export const PRUNE_CHUNK = 5000;
export const PRUNE_MAX_CHUNKS = 20;

const DAY_MS = 24 * 60 * 60 * 1000;

export function retentionCutoffs(now: Date): { logs: Date; results: Date } {
  const results = new Date(now);
  results.setUTCMonth(results.getUTCMonth() - AI_RESULT_MONTHS);
  return { logs: new Date(now.getTime() - AI_LOG_DAYS * DAY_MS), results };
}
