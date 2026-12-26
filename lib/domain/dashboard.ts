// F-21 dashboard figures (AC-21.1, AC-21.2), computed from the budget's buckets only (D-007, D-058).
// Every amount is in the budget's base currency: real amounts are sums of stored base amounts (rule 13).
import { sumAmounts } from "./buckets";
import type { BudgetDetail, ItemView } from "./budgetModel";
import type { IsoDate } from "./dates";

export const OVER_BUDGET_LIMIT = 5;

export type PlanVsActual = { planned: string; actual: string };

export type OverBudgetItem = {
  itemId: string;
  name: string;
  category: string;
  planned: string;
  actual: string;
  over: string;
};

export type DashboardFigures = {
  // Savings so far (real income − real expense) against the goal's target.
  goal: { saved: string; target: string };
  minIncome: { limit: string; actual: string } | null;
  maxExpense: { limit: string; actual: string } | null;
  // Planned = expected amounts of the periods begun by today, as in report R1 (D-155); actual = everything
  // allocated so far.
  income: PlanVsActual;
  expense: PlanVsActual;
  overBudget: OverBudgetItem[];
};

function compare(a: string, b: string): number {
  const diff = sumAmounts([a, `-${b}`]);
  return diff === "0" ? 0 : diff.startsWith("-") ? -1 : 1;
}

// By the period's start, not the due date: a category's monthly line is due on the last day of the month
// (D-152), so by due date anything spent before then would look over budget.
function plannedToDate(item: ItemView, today: IsoDate): string {
  return sumAmounts(item.buckets.filter((b) => b.periodStart <= today).map((b) => b.expectedAmount));
}

function actual(item: ItemView): string {
  return sumAmounts(item.buckets.map((b) => b.realAmount));
}

export function dashboardFigures(budget: BudgetDetail, today: IsoDate): DashboardFigures {
  const totals = {
    income: { planned: [] as string[], actual: [] as string[] },
    expense: { planned: [] as string[], actual: [] as string[] },
  };
  const over: OverBudgetItem[] = [];
  for (const category of budget.categories) {
    for (const item of category.items) {
      const planned = plannedToDate(item, today);
      const real = actual(item);
      totals[category.kind].planned.push(planned);
      totals[category.kind].actual.push(real);
      if (category.kind === "expense" && compare(real, planned) > 0)
        over.push({
          itemId: item.id,
          name: item.name,
          category: category.name,
          planned,
          actual: real,
          over: sumAmounts([real, `-${planned}`]),
        });
    }
  }
  const income = { planned: sumAmounts(totals.income.planned), actual: sumAmounts(totals.income.actual) };
  const expense = { planned: sumAmounts(totals.expense.planned), actual: sumAmounts(totals.expense.actual) };
  return {
    goal: { saved: sumAmounts([income.actual, `-${expense.actual}`]), target: budget.savingsTarget },
    minIncome: budget.minIncome ? { limit: budget.minIncome, actual: income.actual } : null,
    maxExpense: budget.maxExpense ? { limit: budget.maxExpense, actual: expense.actual } : null,
    income,
    expense,
    overBudget: over.sort((a, b) => compare(b.over, a.over)).slice(0, OVER_BUDGET_LIMIT),
  };
}

// Which budget the dashboard shows: the one covering today, else the next to start, else the latest ended.
export function dashboardBudget<T extends { status: string; startDate: IsoDate; endDate: IsoDate }>(
  budgets: T[],
  today: IsoDate,
): T | null {
  const usable = budgets.filter((b) => b.status !== "draft");
  const current = usable.find((b) => b.startDate <= today && today <= b.endDate);
  if (current) return current;
  const upcoming = usable
    .filter((b) => b.startDate > today)
    .sort((a, b) => (a.startDate < b.startDate ? -1 : 1));
  if (upcoming[0]) return upcoming[0];
  const past = usable.filter((b) => b.endDate < today).sort((a, b) => (a.endDate < b.endDate ? 1 : -1));
  return past[0] ?? null;
}

// AC-21.1 recent activity: the last 10 events.
export const RECENT_ACTIVITY_LIMIT = 10;

// AC-21.1: transactions recorded and statement imports finished, newest first, RECENT_ACTIVITY_LIMIT in all.
export type FinishedImport = { id: string; fileName: string; imported: number; finishedAt: Date };
// AC-21.1: an Analyzer, Forecast or Advisor result (weekly or refreshed).
export type AgentActivity = {
  agent: "analyzer" | "forecast" | "advisor";
  trigger: "weekly" | "on_demand";
  createdAt: Date;
  warnings: number | null;
};

export type ActivityEvent<T> =
  | { kind: "transaction"; at: Date; transaction: T }
  | { kind: "import"; at: Date; import: FinishedImport }
  | { kind: "agent"; at: Date; agent: AgentActivity };

export function recentActivity<T extends { createdAt: Date }>(
  transactions: T[],
  imports: FinishedImport[],
  limit = RECENT_ACTIVITY_LIMIT,
  agents: AgentActivity[] = [],
): ActivityEvent<T>[] {
  return [
    ...transactions.map((t) => ({ kind: "transaction" as const, at: t.createdAt, transaction: t })),
    ...imports.map((i) => ({ kind: "import" as const, at: i.finishedAt, import: i })),
    ...agents.map((a) => ({ kind: "agent" as const, at: a.createdAt, agent: a })),
  ]
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, limit);
}

const agentNames = { analyzer: "Analysis", forecast: "Forecast", advisor: "Advice" } as const;
export const agentPaths = { analyzer: "/analyzer", forecast: "/forecast", advisor: "/advisor" } as const;

// "Weekly analysis ready: 3 warnings", "Forecast refreshed".
export function agentActivityText(a: AgentActivity): string {
  const name = agentNames[a.agent];
  const head = a.trigger === "weekly" ? `Weekly ${name.toLowerCase()} ready` : `${name} refreshed`;
  if (a.warnings === null) return head;
  return `${head}: ${a.warnings === 0 ? "no warnings" : a.warnings === 1 ? "1 warning" : `${a.warnings} warnings`}`;
}
