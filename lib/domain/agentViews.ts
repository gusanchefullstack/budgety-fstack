// What the P8 agent screens read (S-10 Automatic, S-12 Needs review, S-22 – S-24, S-08 Alerts). The sample
// data (D-037) uses these shapes, so wiring the real data changes no component. Every amount and share is
// computed by code (AC-23.4); only the `text`, `summary`, `reason`, `rationale` and `method` strings come from
// the model.
import type { IsoDate } from "./dates";

export const DAILY_REFRESH_LIMIT = 5;
export const REFRESH_LIMIT_MESSAGE = `Daily refresh limit reached (${DAILY_REFRESH_LIMIT})`;
export const AUTOMATIC_FAILED_MESSAGE = "We couldn't build a budget automatically. Try Assisted or Manual";

export type AgentKind = "analyzer" | "forecast" | "advisor";

export type AgentBudgetRef = {
  id: string;
  name: string;
  currency: string;
  startDate: IsoDate;
  endDate: IsoDate;
};

export type RefreshState = {
  used: number;
  limit: number;
  // AC-28.3: "paused" at 80% of the monthly cap stops the weekly runs; "stopped" at the cap also stops Refresh.
  ai: "ok" | "paused" | "stopped";
};

// D-118: where a category or item stands against its plan at this point of the period.
export type FindingLevel = "on_track" | "ahead" | "over" | "behind";

export type AnalysisFinding = {
  id: string;
  kind: "income" | "expense";
  category: string;
  item: string | null;
  counterparty: { name: string; domain: string | null } | null;
  planned: string;
  actual: string;
  // Real / planned and the share of the period elapsed, both 0..1+ (code).
  spentShare: number;
  elapsedShare: number;
  level: FindingLevel;
  // One sentence from the model, keyed to this finding's id.
  text: string | null;
};

export type AnalysisView = {
  generatedAt: Date;
  trigger: "weekly" | "on_demand";
  budget: AgentBudgetRef;
  asOf: IsoDate;
  elapsedShare: number;
  totals: {
    income: { planned: string; actual: string };
    expense: { planned: string; actual: string };
    savings: { actual: string; target: string };
    // Expense per day so far vs the plan's daily average (code).
    burnRate: { actualPerDay: string; plannedPerDay: string };
  };
  summary: string;
  warnings: AnalysisFinding[];
  categories: AnalysisFinding[];
  insights: { id: string; text: string }[];
};

export type ForecastLine = {
  id: string;
  kind: "income" | "expense";
  category: string;
  planned: string;
  actualToDate: string;
  projected: string;
  // The real/expected ratio used for future buckets, clamped to 0.5 – 2 (D-114).
  pace: number;
};

export type ForecastView = {
  generatedAt: Date;
  trigger: "weekly" | "on_demand";
  budget: AgentBudgetRef;
  asOf: IsoDate;
  projected: { income: string; expense: string; savings: string };
  goal: { savingsTarget: string; minIncome: string | null; maxExpense: string | null };
  lines: ForecastLine[];
  method: string;
};

export type AdviceAction = {
  id: string;
  title: string;
  detail: string;
  // Expected change in end-of-period savings, computed by code (AC-25.1).
  impact: string;
  category: string;
  item: string | null;
  href: string;
};

export type AdviceView = {
  generatedAt: Date;
  trigger: "weekly" | "on_demand";
  budget: AgentBudgetRef;
  projectedSavings: string;
  savingsTarget: string;
  actions: AdviceAction[];
};

// AC-18.3: AG-02's suggestion for one Needs-review transaction.
export type AllocationSuggestion =
  | { state: "pending" }
  | { state: "none" }
  | { state: "skipped" }
  | {
      state: "ready";
      itemId: string;
      item: string;
      category: string;
      counterparty: { name: string; domain: string | null } | null;
      periodStart: IsoDate;
      periodEnd: IsoDate;
      reason: string;
    };

// F-28 alerts on the dashboard.
export type AlertView = {
  id: string;
  kind: "warning" | "needs_review" | "offer";
  level: "info" | "warning";
  title: string;
  body: string | null;
  href: string;
  createdAt: Date;
};

// AC-15.1: the Automatic draft's rationale per category, shown in the Draft editor.
export type DraftRationale = { categoryId: string; rationale: string };
