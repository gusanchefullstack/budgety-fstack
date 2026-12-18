import "server-only";
import { randomUUID } from "node:crypto";
import type { Database } from "@/lib/data/db";
import {
  allocationHistory,
  reviewTransactions,
  saveSuggestions,
  suggestBudgets,
  suggestedIds,
  suggestItems,
} from "@/lib/data/allocationSuggestions";
import { captureServerEvent } from "@/lib/analytics/server";
import {
  mergeSuggestions,
  rankCandidates,
  SUGGEST_BATCH,
  suggestPromptRow,
  type Candidate,
  type SuggestItem,
  type SuggestOutcome,
} from "@/lib/domain/suggestions";
import { currentAiState, recordAiFailure, recordAiUsage } from "@/lib/ai/meter";
import { allocatorAgent } from "./allocator";

const AGENT = "AG-02";

// D-113: when the Needs review tab opens, suggest for the rows on screen that have none yet, ~20 per call.
// Rows with no candidate get "none" without asking the model. Nothing is allocated here (AC-18.4).
export async function suggestAllocations(
  db: Database,
  userId: string,
  ids: string[],
  now = new Date(),
): Promise<{ suggested: number } | { stopped: true }> {
  if ((await currentAiState(db, now)) === "stopped") return { stopped: true };
  const done = await suggestedIds(db, userId, ids);
  const todo = (
    await reviewTransactions(
      db,
      userId,
      ids.filter((id) => !done.has(id)),
    )
  ).slice(0, SUGGEST_BATCH);
  if (todo.length === 0) return { suggested: 0 };

  const budgets = await suggestBudgets(db, userId);
  const itemsByBudget = new Map<string, SuggestItem[]>();
  const counterparties = todo.flatMap((t) => [t.payorId, t.providerId]).filter((id): id is string => !!id);
  const history = await allocationHistory(db, userId, [...new Set(counterparties)]);

  const ask: { ref: string; transactionId: string; budgetId: string; candidates: Candidate[] }[] = [];
  const outcomes: (SuggestOutcome & { budgetId: string })[] = [];
  for (const tx of todo) {
    const covering = budgets.find((b) => b.startDate <= tx.date && tx.date <= b.endDate);
    if (!covering) continue;
    if (!itemsByBudget.has(covering.id)) itemsByBudget.set(covering.id, await suggestItems(db, covering.id));
    const candidates = rankCandidates(tx, itemsByBudget.get(covering.id)!, history, covering.baseCurrency);
    if (candidates.length === 0)
      outcomes.push({ transactionId: tx.id, status: "none", budgetId: covering.id });
    else ask.push({ ref: `t${ask.length + 1}`, transactionId: tx.id, budgetId: covering.id, candidates });
  }

  if (ask.length > 0) {
    const runId = randomUUID();
    const budgetOf = new Map(ask.map((a) => [a.transactionId, a.budgetId]));
    try {
      const rows = ask.map((a) =>
        suggestPromptRow(
          a.ref,
          todo.find((t) => t.id === a.transactionId)!,
          a.candidates,
        ),
      );
      const { text, usage } = await allocatorAgent().suggest(rows);
      await recordAiUsage(db, {
        userId,
        agent: AGENT,
        runId,
        message: "suggestions",
        usage,
        inputSummary: { transactions: ask.length },
        now,
      });
      for (const o of mergeSuggestions(ask, text))
        outcomes.push({ ...o, budgetId: budgetOf.get(o.transactionId)! });
      captureServerEvent(userId, "agent_run", { agent: AGENT, trigger: "on_demand" });
    } catch (error) {
      // The rows fall back to "allocate by hand"; nothing else changes.
      await recordAiFailure(db, { userId, agent: AGENT, runId, message: "suggestions failed", error });
      for (const a of ask)
        outcomes.push({ transactionId: a.transactionId, status: "none", budgetId: a.budgetId });
    }
  }
  await saveSuggestions(db, userId, outcomes);
  return { suggested: outcomes.filter((o) => o.status === "ready").length };
}
