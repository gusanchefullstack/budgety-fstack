import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import type { BucketView, BudgetDetail, CategoryView, ItemView } from "@/lib/domain/budgetModel";
import {
  adviceFigures,
  analysisFigures,
  budgetFingerprint,
  clampPace,
  elapsedShare,
  findingLevel,
  forecastFigures,
  itemProjection,
  mergeAdvice,
  mergeAnalysis,
} from "@/lib/domain/analysis";
import { budgetVsActual } from "@/lib/domain/reports";
import { aiState, assertUnderTokenTier, batchCostUsd, costUsd, ownerAlertsDue } from "@/lib/domain/aiBudget";

// A 2027 budget with monthly buckets due on the 5th; `reals` are the real amounts of Jan, Feb, Mar….
const monthly = (expected: string, reals: string[]): BucketView[] =>
  Array.from({ length: 12 }, (_, i) => {
    const m = String(i + 1).padStart(2, "0");
    const real = reals[i] ?? "0";
    return {
      id: `b${m}`,
      periodStart: `2027-${m}-01`,
      periodEnd: `2027-${m}-28`,
      expectedAmount: expected,
      expectedDate: `2027-${m}-05`,
      realAmount: real,
      realDate: Number(real) > 0 ? `2027-${m}-05` : null,
    };
  });

const item = (id: string, buckets: BucketView[]): ItemView => ({
  id,
  categoryId: `c-${id}`,
  isCategoryLine: false,
  name: `${id} item`,
  frequency: "monthly",
  amount: buckets[0]!.expectedAmount,
  expectedDate: null,
  weekday: null,
  dayOfMonth: 5,
  month: null,
  intervalN: null,
  intervalUnit: null,
  startDate: "2027-01-01",
  endDate: "2027-12-31",
  payorId: null,
  providerId: null,
  counterparty: null,
  buckets,
});

const category = (
  id: string,
  kind: "income" | "expense",
  buckets: BucketView[],
  nws: CategoryView["needsWantsSavings"] = null,
): CategoryView => ({
  id,
  name: id,
  kind,
  needsWantsSavings: nws,
  monthlyAmount: null,
  items: [item(id, buckets)],
});

const budgetOf = (categories: CategoryView[]): BudgetDetail => ({
  id: "budget-1",
  name: "Household",
  baseCurrency: "USD",
  startDate: "2027-01-01",
  endDate: "2027-12-31",
  status: "active",
  mode: "manual",
  savingsTarget: "5000",
  plannedIncome: "0",
  plannedExpense: "0",
  itemCount: categories.length,
  createdAt: new Date("2026-12-01"),
  minIncome: null,
  maxExpense: null,
  categories,
});

const today = "2027-03-15";
const household = budgetOf([
  category("Salary", "income", monthly("3000", ["3000", "3000", "3000"])),
  category("Freelance", "income", monthly("500", ["0", "100", "0"])),
  category("Rent", "expense", monthly("1000", ["1000", "1000", "1000"]), "needs"),
  category("Groceries", "expense", monthly("100", ["110", "110", "110"]), "needs"),
  category("Dining", "expense", monthly("50", ["300", "300", "100"]), "wants"),
]);

describe("D-118 warning rule", () => {
  it("expense over its whole plan is over", () => {
    expect(
      findingLevel({ kind: "expense", planned: 100, actual: 101, elapsed: 0.2, expectedToDate: 0 }),
    ).toBe("over");
  });
  it("expense at 60% with 40% gone is ahead; at 45% it is not (below the 50% floor)", () => {
    expect(findingLevel({ kind: "expense", planned: 100, actual: 60, elapsed: 0.4, expectedToDate: 0 })).toBe(
      "ahead",
    );
    expect(findingLevel({ kind: "expense", planned: 100, actual: 45, elapsed: 0.2, expectedToDate: 0 })).toBe(
      "on_track",
    );
  });
  it("income under 85% of what was due by today is behind; a bonus not yet due is not", () => {
    expect(
      findingLevel({ kind: "income", planned: 1000, actual: 80, elapsed: 0.5, expectedToDate: 100 }),
    ).toBe("behind");
    expect(findingLevel({ kind: "income", planned: 1000, actual: 0, elapsed: 0.5, expectedToDate: 0 })).toBe(
      "on_track",
    );
  });
});

describe("AC-23.1 / AC-23.4 Analyzer figures", () => {
  const figures = analysisFigures(household, today);
  const r1 = budgetVsActual({ budget: household, range: { from: "2027-01-01", to: "2027-12-31" } });

  it("AC-23.4 totals and category figures equal R1 for the whole budget", () => {
    expect(figures.totals.income).toEqual({
      planned: r1.totals.income.expected,
      actual: r1.totals.income.real,
    });
    expect(figures.totals.expense).toEqual({
      planned: r1.totals.expense.expected,
      actual: r1.totals.expense.real,
    });
    for (const c of r1.categories) {
      const f = figures.categories.find((x) => x.id === `category:${c.id}`)!;
      expect([f.planned, f.actual]).toEqual([c.expected, c.real]);
    }
  });

  it("AC-23.1 execution vs plan in money and time: elapsed share, savings, burn rate", () => {
    expect(figures.elapsedShare).toBeCloseTo(74 / 365, 6);
    expect(figures.totals.savings).toEqual({ actual: "5070", target: "5000" });
    expect(figures.totals.burnRate.actualPerDay).toBe((4030 / 74).toFixed(2));
    expect(figures.totals.burnRate.plannedPerDay).toBe(((1150 * 12) / 365).toFixed(2));
  });

  it("AC-23.1 warnings: dining over plan first, freelance behind; on-track items left out", () => {
    expect(figures.warnings.map((w) => [w.id, w.level])).toEqual([
      ["item:Dining", "over"],
      ["item:Freelance", "behind"],
    ]);
  });

  it("elapsed share is 0 before the budget and 1 after it", () => {
    expect(elapsedShare(household, "2026-12-01")).toBe(0);
    expect(elapsedShare(household, "2028-02-01")).toBe(1);
  });

  it("the model's text attaches only to known findings; insights are capped at 4", () => {
    const view = mergeAnalysis(
      figures,
      {
        summary: "s",
        findings: [
          { id: "item:Dining", text: "Dining is over." },
          { id: "item:Invented", text: "made up" },
        ],
        insights: Array.from({ length: 6 }, (_, i) => ({ text: `i${i}` })),
      },
      { generatedAt: new Date(0), trigger: "on_demand" },
    );
    expect(view.warnings.map((w) => w.text)).toEqual(["Dining is over.", null]);
    expect(view.insights).toHaveLength(4);
    expect(JSON.stringify(view)).not.toContain("made up");
  });
});

describe("AC-24.1 Forecast: plan adjusted by pace (D-114)", () => {
  it("measured buckets count real; the rest count expected × pace", () => {
    const p = itemProjection(household.categories[3]!.items[0]!, today);
    expect(p.pace).toBeCloseTo(1.1, 10);
    expect(p.projected).toBeCloseTo(330 + 9 * 100 * 1.1, 6);
  });
  it("pace is clamped to 0.5 – 2, and is 1 before anything is measured", () => {
    expect(clampPace(6)).toBe(2);
    expect(clampPace(0)).toBe(0.5);
    expect(itemProjection(household.categories[0]!.items[0]!, "2026-12-01").pace).toBe(1);
  });
  it("projected savings = projected income − projected expense, with goal fields", () => {
    const f = forecastFigures(household, today);
    const sum = (kind: string) =>
      f.lines.filter((l) => l.kind === kind).reduce((s, l) => s + Number(l.projected), 0);
    expect(Number(f.projected.savings)).toBeCloseTo(sum("income") - sum("expense"), 2);
    expect(f.lines.find((l) => l.category === "Dining")!.pace).toBe(2);
    expect(f.goal.savingsTarget).toBe("5000");
  });
});

describe("AC-25.1 Advisor candidates", () => {
  const a = adviceFigures(household, today);
  it("impact is computed by code and actions are ranked by it", () => {
    const impacts = a.candidates.map((c) => Number(c.impact));
    expect(impacts).toEqual([...impacts].sort((x, y) => y - x));
    const dining = a.candidates.find((c) => c.id === "pace:Dining")!;
    expect(Number(dining.impact)).toBeCloseTo(700 + 9 * 50 * 2 - 600, 2);
    const groceries = a.candidates.find((c) => c.id === "pace:Groceries")!;
    expect(Number(groceries.impact)).toBeCloseTo(120, 2);
    expect(a.candidates.some((c) => c.id === "income:Freelance")).toBe(true);
  });
  it("unknown ids from the model are ignored and a missing one keeps the code's wording", () => {
    const view = mergeAdvice(
      a,
      {
        actions: [
          { id: "pace:Dining", title: "Cap dining", detail: "d" },
          { id: "pace:Nope", title: "x", detail: "x" },
        ],
      },
      { generatedAt: new Date(0), trigger: "weekly" },
    );
    expect(view.actions.map((x) => x.id)).toEqual(a.candidates.map((c) => c.id));
    expect(view.actions.find((x) => x.id === "pace:Dining")!.title).toBe("Cap dining");
    expect(view.actions[0]!.id).toBe("income:Freelance");
    expect(view.actions.find((x) => x.id === "pace:Groceries")!.title).toBe(
      "Bring Groceries item back to plan",
    );
  });
});

describe("AC-23.3 fingerprint", () => {
  it("is stable for the same data and changes when a real amount changes", () => {
    expect(budgetFingerprint(household)).toBe(budgetFingerprint(structuredClone(household)));
    const changed = structuredClone(household);
    changed.categories[3]!.items[0]!.buckets[3]!.realAmount = "5";
    expect(budgetFingerprint(changed)).not.toBe(budgetFingerprint(household));
  });
});

describe("AC-28.3 AI meter (D-069)", () => {
  it("runs below 80% of the cap, pauses weekly runs from 80%, stops at the cap", () => {
    expect(aiState(7.99, 10)).toBe("ok");
    expect(aiState(8, 10)).toBe("paused");
    expect(aiState(10, 10)).toBe("stopped");
  });
  it("batch requests cost half", () => {
    expect(batchCostUsd(1_000_000, 1_000_000)).toBeCloseTo(costUsd(1_000_000, 1_000_000) / 2, 10);
  });
  it("the owner is emailed once at 50% and once at 80%", () => {
    expect(ownerAlertsDue(5.2, 10, [])).toEqual([0.5]);
    expect(ownerAlertsDue(8.1, 10, [0.5])).toEqual([0.8]);
    expect(ownerAlertsDue(9, 10, [0.5, 0.8])).toEqual([]);
  });
  it("R-12 refuses a request that could cross the 100k-token tier", () => {
    expect(() => assertUnderTokenTier("x".repeat(30_000))).not.toThrow();
    expect(() => assertUnderTokenTier("x".repeat(300_000))).toThrow(/too large/);
  });
});

describe("analystPrompt", () => {
  it("sends amounts without padding zeros, so the text quotes 5000 not 5000.0000", async () => {
    const { analystPrompt } = await import("@/lib/agents/analyst");
    const prompt = analystPrompt("advisor", {
      savingsTarget: "5000.0000",
      projectedSavings: "-22000.00",
      perDay: "62.5",
      date: "2027-01-15",
      name: "Rent 2.50",
    } as never);
    expect(prompt).toContain('"savingsTarget":"5000"');
    expect(prompt).toContain('"projectedSavings":"-22000"');
    expect(prompt).toContain('"perDay":"62.50"');
    expect(prompt).toContain('"date":"2027-01-15"');
    expect(prompt).toContain('"name":"Rent 2.50"');
  });
});
