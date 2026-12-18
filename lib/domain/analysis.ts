// F-23 – F-25: the figures behind the Analyzer, Forecast and Advisor, computed by code from the budget's buckets
// (the same data as the dashboard and reports R1/R2, D-058). The model only writes text keyed to the ids made
// here (AC-23.4); anything it returns for an unknown id is dropped.
import { createHash } from "node:crypto";
import { sumAmounts } from "./buckets";
import type { BudgetDetail, ItemView } from "./budgetModel";
import type { CategoryKind } from "./budgets";
import { daysBetween, minDate, type IsoDate } from "./dates";
import { budgetVsActual, notDue } from "./reports";
import type {
  AdviceAction,
  AdviceView,
  AgentBudgetRef,
  AnalysisFinding,
  AnalysisView,
  FindingLevel,
  ForecastLine,
  ForecastView,
} from "./agentViews";

const n = Number;
const money = (value: number) => value.toFixed(2);
const neg = (a: string) => (a.startsWith("-") ? a.slice(1) : `-${a}`);

export function budgetRef(budget: BudgetDetail): AgentBudgetRef {
  return {
    id: budget.id,
    name: budget.name,
    currency: budget.baseCurrency,
    startDate: budget.startDate,
    endDate: budget.endDate,
  };
}

export function periodDays(budget: { startDate: IsoDate; endDate: IsoDate }): number {
  return daysBetween(budget.startDate, budget.endDate) + 1;
}

// Days of the budget gone by the end of today (0 before it starts, all of it after it ends).
export function elapsedDays(budget: { startDate: IsoDate; endDate: IsoDate }, today: IsoDate): number {
  if (today < budget.startDate) return 0;
  return daysBetween(budget.startDate, minDate(today, budget.endDate)) + 1;
}

export function elapsedShare(budget: { startDate: IsoDate; endDate: IsoDate }, today: IsoDate): number {
  return elapsedDays(budget, today) / periodDays(budget);
}

// D-118: the warning rule. Expenses compare the share of the plan used with the share of the period gone;
// income compares what arrived with what was expected by today (so a bonus due in December isn't "behind").
export const AHEAD_POINTS = 0.15;
export const AHEAD_MIN_SHARE = 0.5;
export const BEHIND_SHARE = 0.85;

export function findingLevel(input: {
  kind: CategoryKind;
  planned: number;
  actual: number;
  elapsed: number;
  expectedToDate: number;
}): FindingLevel {
  const { kind, planned, actual, elapsed, expectedToDate } = input;
  if (kind === "expense") {
    if (actual > planned + 0.005) return "over";
    const share = planned > 0 ? actual / planned : 0;
    if (share >= AHEAD_MIN_SHARE && share - elapsed >= AHEAD_POINTS) return "ahead";
    return "on_track";
  }
  if (expectedToDate > 0 && actual < expectedToDate * BEHIND_SHARE) return "behind";
  return "on_track";
}

function expectedToDate(item: ItemView, today: IsoDate): number {
  return item.buckets
    .filter((b) => (b.expectedDate ?? b.periodEnd) <= today)
    .reduce((sum, b) => sum + n(b.expectedAmount), 0);
}

const severity: Record<FindingLevel, number> = { over: 0, ahead: 1, behind: 2, on_track: 3 };
export const MAX_WARNINGS = 8;

// The code half of an Analyzer result: every figure, no text yet.
export type AnalysisFigures = Omit<AnalysisView, "generatedAt" | "trigger" | "summary" | "insights">;

export function analysisFigures(budget: BudgetDetail, today: IsoDate): AnalysisFigures {
  const range = { from: budget.startDate, to: budget.endDate };
  const r1 = budgetVsActual({ budget, range });
  const elapsed = elapsedShare(budget, today);
  const itemsById = new Map(budget.categories.flatMap((c) => c.items.map((i) => [i.id, i] as const)));

  const warnings: AnalysisFinding[] = [];
  const categories: AnalysisFinding[] = r1.categories.map((category) => {
    let categoryToDate = 0;
    for (const line of category.items) {
      const item = itemsById.get(line.id)!;
      const toDate = expectedToDate(item, today);
      categoryToDate += toDate;
      const level = findingLevel({
        kind: category.kind,
        planned: n(line.expected),
        actual: n(line.real),
        elapsed,
        expectedToDate: toDate,
      });
      if (level !== "on_track")
        warnings.push({
          id: `item:${line.id}`,
          kind: category.kind,
          category: category.name,
          item: line.name,
          counterparty: line.brand ? { name: line.brand.name, domain: line.brand.domain } : null,
          planned: line.expected,
          actual: line.real,
          spentShare: n(line.expected) > 0 ? n(line.real) / n(line.expected) : 0,
          elapsedShare: elapsed,
          level,
          text: null,
        });
    }
    const brands = category.items.map((i) => i.brand).filter((b) => b !== null);
    return {
      id: `category:${category.id}`,
      kind: category.kind,
      category: category.name,
      item: null,
      counterparty: brands.length === 1 ? { name: brands[0]!.name, domain: brands[0]!.domain } : null,
      planned: category.expected,
      actual: category.real,
      spentShare: n(category.expected) > 0 ? n(category.real) / n(category.expected) : 0,
      elapsedShare: elapsed,
      level: findingLevel({
        kind: category.kind,
        planned: n(category.expected),
        actual: n(category.real),
        elapsed,
        expectedToDate: categoryToDate,
      }),
      text: null,
    };
  });

  warnings.sort(
    (a, b) =>
      severity[a.level] - severity[b.level] ||
      b.spentShare - b.elapsedShare - (a.spentShare - a.elapsedShare),
  );

  const income = r1.totals.income;
  const expense = r1.totals.expense;
  const days = elapsedDays(budget, today);
  return {
    budget: budgetRef(budget),
    asOf: minDate(today, budget.endDate),
    elapsedShare: elapsed,
    totals: {
      income: { planned: income.expected, actual: income.real },
      expense: { planned: expense.expected, actual: expense.real },
      savings: { actual: sumAmounts([income.real, neg(expense.real)]), target: budget.savingsTarget },
      burnRate: {
        actualPerDay: money(days > 0 ? n(expense.real) / days : 0),
        plannedPerDay: money(n(expense.expected) / periodDays(budget)),
      },
    },
    warnings: warnings.slice(0, MAX_WARNINGS),
    categories,
  };
}

// ── Forecast: "plan adjusted by pace" (D-114) ────────────────────────────────────────────────────────

export const PACE_MIN = 0.5;
export const PACE_MAX = 2;

export function clampPace(pace: number): number {
  return Math.min(PACE_MAX, Math.max(PACE_MIN, pace));
}

// Past buckets count what really happened; buckets not due yet count the plan × the item's pace so far
// (real / expected over its measured buckets), clamped. No measured bucket yet → pace 1.
export function itemProjection(
  item: ItemView,
  today: IsoDate,
): { measuredReal: number; measuredExpected: number; future: number; pace: number; projected: number } {
  let measuredReal = 0;
  let measuredExpected = 0;
  let future = 0;
  for (const b of item.buckets) {
    if (notDue(b, today)) future += n(b.expectedAmount);
    else {
      measuredReal += n(b.realAmount);
      measuredExpected += n(b.expectedAmount);
    }
  }
  const pace = measuredExpected > 0 ? clampPace(measuredReal / measuredExpected) : 1;
  return { measuredReal, measuredExpected, future, pace, projected: measuredReal + future * pace };
}

export type ForecastFigures = Omit<ForecastView, "generatedAt" | "trigger" | "method">;

export function forecastFigures(budget: BudgetDetail, today: IsoDate): ForecastFigures {
  const lines: ForecastLine[] = [];
  const totals = { income: 0, expense: 0 };
  for (const category of budget.categories) {
    let planned = 0;
    let actual = 0;
    let projected = 0;
    let measuredReal = 0;
    let measuredExpected = 0;
    for (const item of category.items) {
      const p = itemProjection(item, today);
      planned += item.buckets.reduce((s, b) => s + n(b.expectedAmount), 0);
      actual += item.buckets.reduce((s, b) => s + n(b.realAmount), 0);
      projected += p.projected;
      measuredReal += p.measuredReal;
      measuredExpected += p.measuredExpected;
    }
    if (category.items.length === 0) continue;
    totals[category.kind] += projected;
    lines.push({
      id: `category:${category.id}`,
      kind: category.kind,
      category: category.name,
      planned: money(planned),
      actualToDate: money(actual),
      projected: money(projected),
      pace: measuredExpected > 0 ? clampPace(measuredReal / measuredExpected) : 1,
    });
  }
  return {
    budget: budgetRef(budget),
    asOf: minDate(today, budget.endDate),
    projected: {
      income: money(totals.income),
      expense: money(totals.expense),
      savings: money(totals.income - totals.expense),
    },
    goal: { savingsTarget: budget.savingsTarget, minIncome: budget.minIncome, maxExpense: budget.maxExpense },
    lines,
  };
}

// ── Advice: candidate actions with their impact, computed by code (AC-25.1) ─────────────────────────

export const MAX_ACTIONS = 5;
export const WANTS_CUT = 0.1;

export type AdviceCandidate = Omit<AdviceAction, "title" | "detail"> & {
  // What the code found, for the model to phrase: e.g. "projected 720.00 over plan".
  basis: "over_pace" | "income_behind" | "trim_wants";
  planned: string;
  projected: string;
};

export type AdviceFigures = Omit<AdviceView, "generatedAt" | "trigger" | "actions"> & {
  candidates: AdviceCandidate[];
};

export function adviceFigures(budget: BudgetDetail, today: IsoDate): AdviceFigures {
  const href = `/budgets/${budget.id}`;
  const candidates: AdviceCandidate[] = [];
  let projectedSavings = 0;
  for (const category of budget.categories) {
    for (const item of category.items) {
      const p = itemProjection(item, today);
      const planned = item.buckets.reduce((s, b) => s + n(b.expectedAmount), 0);
      projectedSavings += category.kind === "income" ? p.projected : -p.projected;
      const base = { category: category.name, item: item.name, href, planned: money(planned) };
      if (category.kind === "expense" && p.projected - planned >= 1) {
        candidates.push({
          ...base,
          id: `pace:${item.id}`,
          basis: "over_pace",
          impact: money(p.projected - planned),
          projected: money(p.projected),
        });
      } else if (category.kind === "income" && planned - p.projected >= 1) {
        candidates.push({
          ...base,
          id: `income:${item.id}`,
          basis: "income_behind",
          impact: money(planned - p.projected),
          projected: money(p.projected),
        });
      } else if (category.kind === "expense" && category.needsWantsSavings === "wants" && p.future >= 10) {
        candidates.push({
          ...base,
          id: `wants:${item.id}`,
          basis: "trim_wants",
          impact: money(p.future * p.pace * WANTS_CUT),
          projected: money(p.projected),
        });
      }
    }
  }
  candidates.sort((a, b) => n(b.impact) - n(a.impact));
  return {
    budget: budgetRef(budget),
    projectedSavings: money(projectedSavings),
    savingsTarget: budget.savingsTarget,
    candidates: candidates.slice(0, MAX_ACTIONS),
  };
}

// ── Fingerprint (AC-23.3) ────────────────────────────────────────────────────────────────────────────

// What a run reads: the budget's dates, goal, items and their buckets (expected and real). The same
// fingerprint means no transaction, budget or item changed, so the weekly run is skipped.
export function budgetFingerprint(budget: BudgetDetail): string {
  const shape = {
    d: [
      budget.startDate,
      budget.endDate,
      budget.baseCurrency,
      budget.savingsTarget,
      budget.minIncome,
      budget.maxExpense,
    ],
    c: budget.categories.map((c) => [
      c.id,
      c.kind,
      c.needsWantsSavings,
      c.items.map((i) => [
        i.id,
        i.amount,
        i.frequency,
        i.startDate,
        i.endDate,
        i.buckets.map((b) => [b.periodStart, b.expectedAmount, b.expectedDate, b.realAmount, b.realDate]),
      ]),
    ]),
  };
  return createHash("sha256").update(JSON.stringify(shape)).digest("hex").slice(0, 32);
}

// ── Merging the model's text into the figures ─────────────────────────────────────────────────────────

export type AnalysisText = {
  summary: string;
  findings: { id: string; text: string }[];
  insights: { text: string }[];
};

export function mergeAnalysis(
  figures: AnalysisFigures,
  text: AnalysisText,
  meta: { generatedAt: Date; trigger: "weekly" | "on_demand" },
): AnalysisView {
  const byId = new Map(text.findings.map((f) => [f.id, f.text]));
  return {
    ...figures,
    ...meta,
    summary: text.summary,
    warnings: figures.warnings.map((w) => ({ ...w, text: byId.get(w.id) ?? null })),
    insights: text.insights.slice(0, 4).map((i, index) => ({ id: `insight:${index}`, text: i.text })),
  };
}

export function mergeForecast(
  figures: ForecastFigures,
  text: { method: string },
  meta: { generatedAt: Date; trigger: "weekly" | "on_demand" },
): ForecastView {
  return { ...figures, ...meta, method: text.method };
}

export function mergeAdvice(
  figures: AdviceFigures,
  text: { actions: { id: string; title: string; detail: string }[] },
  meta: { generatedAt: Date; trigger: "weekly" | "on_demand" },
): AdviceView {
  const byId = new Map(text.actions.map((a) => [a.id, a]));
  const { candidates, ...rest } = figures;
  return {
    ...rest,
    ...meta,
    actions: candidates.map((c) => {
      const written = byId.get(c.id) ?? fallbackAction(c);
      return {
        id: c.id,
        title: written.title,
        detail: written.detail,
        impact: c.impact,
        category: c.category,
        item: c.item,
        href: c.href,
      };
    }),
  };
}

// Plain wording when the model left a candidate out, so no computed action is lost.
export function fallbackAction(c: AdviceCandidate): { title: string; detail: string } {
  const name = c.item ?? c.category;
  if (c.basis === "over_pace")
    return {
      title: `Bring ${name} back to plan`,
      detail: `${name} is projected at ${c.projected} against ${c.planned} planned.`,
    };
  if (c.basis === "income_behind")
    return {
      title: `Catch up on ${name} or lower its plan`,
      detail: `${name} is projected at ${c.projected} against ${c.planned} planned.`,
    };
  return {
    title: `Trim ${name} by ${Math.round(WANTS_CUT * 100)}%`,
    detail: `Spending a little less on ${name} for the rest of the budget adds to your savings.`,
  };
}
