import "server-only";
import { randomUUID } from "node:crypto";
import type { Database } from "@/lib/data/db";
import { getDashboardBudget } from "@/lib/data/dashboard";
import { saveAgentResult } from "@/lib/data/agentResults";
import { syncWarningAlerts } from "@/lib/data/alerts";
import { getUserCounter, takeDailyRefresh } from "@/lib/data/usage";
import { captureServerEvent } from "@/lib/analytics/server";
import { AI_PAUSED_MESSAGE } from "@/lib/domain/aiBudget";
import {
  DAILY_REFRESH_LIMIT,
  REFRESH_LIMIT_MESSAGE,
  type AgentKind,
  type AnalysisView,
  type RefreshState,
} from "@/lib/domain/agentViews";
import {
  adviceFigures,
  analysisFigures,
  budgetFingerprint,
  forecastFigures,
  mergeAdvice,
  mergeAnalysis,
  mergeForecast,
} from "@/lib/domain/analysis";
import type { BudgetDetail } from "@/lib/domain/budgetModel";
import type { IsoDate } from "@/lib/domain/dates";
import { currentAiState, recordAiFailure, recordAiUsage } from "@/lib/ai/meter";
import { AGENT_CODES, analystAgent, type AnalystFigures, type AnalystText } from "./analyst";

export const REFRESH_FAILED =
  "We couldn't refresh this just now. You're seeing the last result; try again later.";
export const NO_BUDGET = "Create a budget first: the analysis needs one.";

const refreshKey = (day: IsoDate) => `refresh:${day}`;

export function figuresFor<K extends AgentKind>(
  kind: K,
  budget: BudgetDetail,
  today: IsoDate,
): AnalystFigures[K] {
  if (kind === "analyzer") return analysisFigures(budget, today) as AnalystFigures[K];
  if (kind === "forecast") return forecastFigures(budget, today) as AnalystFigures[K];
  return adviceFigures(budget, today) as AnalystFigures[K];
}

export function mergeResult<K extends AgentKind>(
  kind: K,
  figures: AnalystFigures[K],
  text: AnalystText[K],
  meta: { generatedAt: Date; trigger: "weekly" | "on_demand" },
): unknown {
  if (kind === "analyzer")
    return mergeAnalysis(figures as AnalystFigures["analyzer"], text as AnalystText["analyzer"], meta);
  if (kind === "forecast")
    return mergeForecast(figures as AnalystFigures["forecast"], text as AnalystText["forecast"], meta);
  return mergeAdvice(figures as AnalystFigures["advisor"], text as AnalystText["advisor"], meta);
}

// Store a finished result and, for the Analyzer, refresh the warning alerts (F-28).
export async function storeAnalystResult(
  db: Database,
  input: {
    userId: string;
    budgetId: string;
    kind: AgentKind;
    trigger: "weekly" | "on_demand";
    fingerprint: string;
    view: unknown;
    now: Date;
  },
): Promise<void> {
  await saveAgentResult(db, {
    userId: input.userId,
    budgetId: input.budgetId,
    agent: input.kind,
    trigger: input.trigger,
    fingerprint: input.fingerprint,
    data: input.view,
    createdAt: input.now,
  });
  if (input.kind === "analyzer")
    await syncWarningAlerts(db, input.userId, input.budgetId, (input.view as AnalysisView).warnings);
}

export async function refreshState(db: Database, userId: string, today: IsoDate): Promise<RefreshState> {
  const [used, ai] = await Promise.all([getUserCounter(db, userId, refreshKey(today)), currentAiState(db)]);
  return { used, limit: DAILY_REFRESH_LIMIT, ai };
}

// AC-23.2 / D-115: Refresh runs this page's agent now and uses 1 of the day's 5 (shared by AG-03/04/05).
export async function refreshAnalyst(
  db: Database,
  input: { userId: string; kind: AgentKind; today: IsoDate; now?: Date },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const now = input.now ?? new Date();
  const budget = await getDashboardBudget(db, input.userId, input.today);
  if (!budget) return { ok: false, error: NO_BUDGET };
  if ((await currentAiState(db, now)) === "stopped") return { ok: false, error: AI_PAUSED_MESSAGE };
  const taken = await takeDailyRefresh(db, input.userId, input.today, DAILY_REFRESH_LIMIT);
  if (taken === null) return { ok: false, error: REFRESH_LIMIT_MESSAGE };

  const runId = randomUUID();
  const agent = AGENT_CODES[input.kind];
  try {
    const figures = figuresFor(input.kind, budget, input.today);
    const { text, usage } = await analystAgent().write(input.kind, figures);
    await recordAiUsage(db, {
      userId: input.userId,
      agent,
      runId,
      message: `${input.kind} on demand`,
      usage,
      inputSummary: { kind: input.kind, trigger: "on_demand" },
      now,
    });
    const view = mergeResult(input.kind, figures, text, { generatedAt: now, trigger: "on_demand" });
    await storeAnalystResult(db, {
      userId: input.userId,
      budgetId: budget.id,
      kind: input.kind,
      trigger: "on_demand",
      fingerprint: budgetFingerprint(budget),
      view,
      now,
    });
    captureServerEvent(input.userId, "agent_run", { agent, trigger: "on_demand" });
    return { ok: true };
  } catch (error) {
    await recordAiFailure(db, { userId: input.userId, agent, runId, message: `${input.kind} failed`, error });
    return { ok: false, error: REFRESH_FAILED };
  }
}
