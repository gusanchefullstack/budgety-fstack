import "server-only";
import type { Database } from "@/lib/data/db";
import { addToAppCounter, getAppCounter, writeAgentLog } from "@/lib/data/usage";
import {
  aiSpendKey,
  aiState,
  batchCostUsd,
  costUsd,
  monthlyCapUsd,
  type AiState,
} from "@/lib/domain/aiBudget";

export type AiUsage = { tokensIn: number; tokensOut: number };

export function capUsd(): number {
  return monthlyCapUsd(process.env.AI_MONTHLY_CAP_USD);
}

// The app-wide AI state this month (D-069, AC-28.3).
export async function currentAiState(db: Database, now = new Date()): Promise<AiState> {
  return aiState(await getAppCounter(db, aiSpendKey(now)), capUsd());
}

// Every AI call: cost into the month's meter and an agent_logs row (architecture § 5.2). No amounts, names or
// free text in the summary (architecture § 9).
export async function recordAiUsage(
  db: Database,
  entry: {
    userId: string | null;
    agent: string;
    runId: string;
    message: string;
    usage: AiUsage;
    batch?: boolean;
    // Tool fees on top of tokens (web search, D-057).
    extraUsd?: number;
    inputSummary?: Record<string, string | number | boolean>;
    now?: Date;
  },
): Promise<number> {
  const cost =
    (entry.batch ? batchCostUsd : costUsd)(entry.usage.tokensIn, entry.usage.tokensOut) +
    (entry.extraUsd ?? 0);
  await addToAppCounter(db, aiSpendKey(entry.now ?? new Date()), cost);
  await writeAgentLog(db, {
    userId: entry.userId,
    agent: entry.agent,
    runId: entry.runId,
    level: "info",
    message: entry.message,
    inputSummary: entry.inputSummary,
    tokensIn: entry.usage.tokensIn,
    tokensOut: entry.usage.tokensOut,
    costUsd: cost,
  });
  return cost;
}

export async function recordAiFailure(
  db: Database,
  entry: { userId: string | null; agent: string; runId: string; message: string; error: unknown },
): Promise<void> {
  await writeAgentLog(db, {
    userId: entry.userId,
    agent: entry.agent,
    runId: entry.runId,
    level: "error",
    message: entry.message,
    error:
      entry.error instanceof Error ? entry.error.message.slice(0, 500) : String(entry.error).slice(0, 500),
  });
}
