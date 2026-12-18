import "server-only";
import type { Database } from "@/lib/data/db";
import { getDashboardBudget } from "@/lib/data/dashboard";
import { latestAgentResult } from "@/lib/data/agentResults";
import type { AgentKind, RefreshState } from "@/lib/domain/agentViews";
import type { BudgetDetail } from "@/lib/domain/budgetModel";
import type { IsoDate } from "@/lib/domain/dates";
import { refreshState } from "./analystRuns";

// What S-22 – S-24 load: the dashboard's budget, its latest result for this agent, and the Refresh state.
// generatedAt and trigger come from the row (jsonb turns Dates into strings).
export async function loadAnalystPage<T extends { generatedAt: Date; trigger: "weekly" | "on_demand" }>(
  db: Database,
  userId: string,
  kind: AgentKind,
  today: IsoDate,
): Promise<{ budget: BudgetDetail | null; result: T | null; refresh: RefreshState }> {
  const [budget, refresh] = await Promise.all([
    getDashboardBudget(db, userId, today),
    refreshState(db, userId, today),
  ]);
  if (!budget) return { budget, result: null, refresh };
  const row = await latestAgentResult<T>(db, userId, budget.id, kind);
  return {
    budget,
    refresh,
    result: row ? { ...row.data, generatedAt: row.createdAt, trigger: row.trigger } : null,
  };
}
