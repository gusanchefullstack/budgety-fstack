import { describe, expect, it } from "vitest";
import type { BucketView, BudgetDetail, CategoryView } from "@/lib/domain/budgetModel";
import {
  amountAccuracy,
  budgetVsActual,
  bucketExecution,
  buildReport,
  cashFlowByAccount,
  defaultRangeEnd,
  isReportId,
  moneyFlow,
  monthlyTrend,
  monthsOf,
  notDue,
  reportIds,
  reportRange,
  savingsAndGoal,
  spendingShare,
  timingDeviation,
  type ReportInput,
  type ReportTransaction,
} from "@/lib/domain/reports";
import { pdfFileName, reportPdfModel } from "@/lib/domain/reportPdf";
import { agentActivityText, recentActivity } from "@/lib/domain/dashboard";
import { accuracyStep, bucketLabel, cellStyle, timingText } from "@/components/reports/bucketScale";

const bucket = (month: number, expected: string, real: string, realDay: number | null): BucketView => {
  const m = String(month).padStart(2, "0");
  return {
    id: `b${month}-${expected}`,
    periodStart: `2027-${m}-01`,
    periodEnd: `2027-${m}-28`,
    expectedAmount: expected,
    expectedDate: `2027-${m}-05`,
    realAmount: real,
    realDate: realDay === null ? null : `2027-${m}-${String(realDay).padStart(2, "0")}`,
  };
};

const category = (
  id: string,
  kind: "income" | "expense",
  nws: CategoryView["needsWantsSavings"],
  buckets: BucketView[],
  counterparty: { name: string; domain: string | null } | null = null,
): CategoryView => ({
  id,
  name: id,
  kind,
  needsWantsSavings: nws,
  monthlyAmount: null,
  items: [
    {
      id: `${id}-item`,
      categoryId: id,
      isCategoryLine: false,
      name: `${id} item`,
      frequency: "monthly",
      amount: buckets[0]?.expectedAmount ?? "0",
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
      counterparty,
      buckets,
    },
  ],
});

function budgetOf(categories: CategoryView[], extra: Partial<BudgetDetail> = {}): BudgetDetail {
  return {
    id: "b",
    name: "Household",
    baseCurrency: "USD",
    startDate: "2027-01-01",
    endDate: "2027-12-31",
    status: "active",
    mode: "manual",
    savingsTarget: "2000",
    plannedIncome: "0",
    plannedExpense: "0",
    itemCount: categories.length,
    createdAt: new Date("2026-12-01"),
    minIncome: "5000",
    maxExpense: "2500",
    categories,
    ...extra,
  };
}

const tx = (
  date: string,
  type: ReportTransaction["type"],
  base: string,
  accountId = "a1",
  to: string | null = null,
) => ({
  date,
  type,
  base,
  accountId,
  toAccountId: to,
});

// Jan–Feb history: salary 3000 + 3100, rent 1000 + 1100 (Feb over plan), fun 150 (wants), gifts 40 (no group).
const BUDGET = budgetOf([
  category(
    "Salary",
    "income",
    null,
    [bucket(1, "3000", "3000", 5), bucket(2, "3000", "3100", 3), bucket(3, "3000", "0", null)],
    {
      name: "Acme",
      domain: "acme.com",
    },
  ),
  category("Rent", "expense", "needs", [
    bucket(1, "1000", "1000", 5),
    bucket(2, "1000", "1100", 9),
    bucket(3, "1000", "0", null),
  ]),
  category("Fun", "expense", "wants", [bucket(1, "200", "150", 4)]),
  category("Gifts", "expense", null, [bucket(2, "50", "40", 14)]),
]);

const INPUT: ReportInput = {
  budget: BUDGET,
  range: { from: "2027-01-01", to: "2027-02-28" },
  today: "2027-03-02",
  allocated: [
    tx("2027-01-05", "income", "3000"),
    tx("2027-02-03", "income", "3100"),
    tx("2027-01-05", "expense", "1000"),
    tx("2027-02-09", "expense", "1100"),
    tx("2027-01-04", "expense", "150", "a2"),
    tx("2027-02-14", "expense", "40", "a2"),
  ],
  flows: [
    tx("2027-01-05", "income", "3000"),
    tx("2027-02-03", "income", "3100"),
    tx("2027-01-05", "expense", "1000"),
    tx("2027-02-09", "expense", "1100"),
    tx("2027-01-04", "expense", "150", "a2"),
    tx("2027-02-14", "expense", "40", "a2"),
    tx("2027-02-20", "transfer", "500", "a1", "a2"),
    tx("2027-03-10", "income", "999"),
  ],
  accounts: [
    { id: "a1", name: "Checking", institution: "Chase", domain: null },
    { id: "a2", name: "Card", institution: "Chase", domain: null },
    { id: "a3", name: "Unused", institution: null, domain: null },
  ],
};

describe("report ranges (AC-22.1)", () => {
  it("AC-22.1 defaults to the budget so far, clipped to the budget", () => {
    expect(reportRange(BUDGET, "2027-03-02", {})).toEqual({ from: "2027-01-01", to: "2027-03-02" });
    expect(reportRange(BUDGET, "2028-05-01", {})).toEqual({ from: "2027-01-01", to: "2027-12-31" });
  });

  it("AC-22.1 a budget that hasn't started defaults to its whole period", () => {
    expect(defaultRangeEnd(BUDGET, "2026-12-17")).toBe("2027-12-31");
    expect(reportRange(BUDGET, "2026-12-17", {})).toEqual({ from: "2027-01-01", to: "2027-12-31" });
  });

  it("AC-22.1 a requested range is clipped, swapped when reversed, and junk is ignored", () => {
    expect(reportRange(BUDGET, "2027-03-02", { from: "2026-01-01", to: "2030-01-01" })).toEqual({
      from: "2027-01-01",
      to: "2027-12-31",
    });
    expect(reportRange(BUDGET, "2027-03-02", { from: "2027-06-30", to: "2027-02-01" })).toEqual({
      from: "2027-02-01",
      to: "2027-06-30",
    });
    expect(reportRange(BUDGET, "2027-03-02", { from: "nope", to: "2027-13-45" })).toEqual({
      from: "2027-01-01",
      to: "2027-03-02",
    });
  });

  it("AC-22.1 months of a range", () => {
    expect(monthsOf({ from: "2026-11-15", to: "2027-02-01" })).toEqual([
      "2026-11",
      "2026-12",
      "2027-01",
      "2027-02",
    ]);
  });

  it("report ids", () => {
    expect(reportIds).toHaveLength(7);
    expect(isReportId("r7")).toBe(true);
    expect(isReportId("r8")).toBe(false);
    expect(isReportId(undefined)).toBe(false);
  });
});

describe("R1 budget vs actual (AC-22.1)", () => {
  it("AC-22.1 totals and differences by category and item, buckets whose period starts in the range", () => {
    const r1 = budgetVsActual(INPUT);
    expect(r1.totals.income).toEqual({ name: "Income", expected: "6000", real: "6100", difference: "100" });
    expect(r1.totals.expense).toEqual({ name: "Expenses", expected: "2250", real: "2290", difference: "40" });
    const rent = r1.categories.find((c) => c.id === "Rent")!;
    expect(rent.items[0]).toMatchObject({ expected: "2000", real: "2100", difference: "100" });
    expect(r1.categories.find((c) => c.id === "Salary")!.items[0]!.brand).toEqual({
      name: "Acme",
      domain: "acme.com",
    });
    expect(r1.empty).toBe(false);
  });

  it("AC-22.3 a range with no buckets is empty", () => {
    expect(budgetVsActual({ budget: BUDGET, range: { from: "2027-06-01", to: "2027-06-30" } }).empty).toBe(
      true,
    );
  });
});

describe("R2 bucket execution (AC-22.4)", () => {
  it("AC-22.4 amount accuracy is (real − expected) / expected", () => {
    expect(amountAccuracy("1000", "1100")).toBeCloseTo(0.1);
    expect(amountAccuracy("1000", "900")).toBeCloseTo(-0.1);
    expect(amountAccuracy("1000", "1000")).toBe(0);
    expect(amountAccuracy("0", "50")).toBeNull();
  });

  it("AC-22.4 timing deviation is real date − expected date in days", () => {
    expect(timingDeviation("2027-02-05", "2027-02-09")).toBe(4);
    expect(timingDeviation("2027-02-05", "2027-02-03")).toBe(-2);
    expect(timingDeviation("2027-02-05", null)).toBeNull();
    expect(timingDeviation(null, "2027-02-05")).toBeNull();
  });

  it("AC-22.4 a bucket that isn't due yet has no accuracy", () => {
    expect(
      notDue({ periodStart: "2027-04-01", expectedDate: "2027-04-05", realAmount: "0" }, "2027-03-02"),
    ).toBe(true);
    expect(
      notDue({ periodStart: "2027-03-01", expectedDate: "2027-03-05", realAmount: "0" }, "2027-03-02"),
    ).toBe(true);
    expect(
      notDue({ periodStart: "2027-03-01", expectedDate: "2027-03-05", realAmount: "10" }, "2027-03-02"),
    ).toBe(false);
    expect(
      notDue({ periodStart: "2027-02-01", expectedDate: "2027-02-05", realAmount: "0" }, "2027-03-02"),
    ).toBe(false);
  });

  it("AC-22.4 a past bucket with nothing expected is due but has no accuracy", () => {
    const budget = budgetOf([category("Extra", "expense", "wants", [bucket(1, "0", "50", 9)])]);
    const [b] = bucketExecution({ budget, range: INPUT.range, today: "2027-03-02" }).items[0]!.buckets;
    expect(b).toMatchObject({ notDue: false, accuracy: null, timingDays: 4 });
  });

  it("AC-22.4 a bucket paid ahead of its period is measured", () => {
    expect(
      notDue({ periodStart: "2027-04-01", expectedDate: "2027-04-05", realAmount: "900" }, "2027-03-02"),
    ).toBe(false);
  });

  it("AC-22.4 per item and bucket: over, under, early, late, missing", () => {
    const r2 = bucketExecution({ ...INPUT, range: { from: "2027-01-01", to: "2027-03-31" } });
    const rent = r2.items.find((i) => i.id === "Rent-item")!;
    expect(rent.buckets.map((b) => [b.accuracy, b.timingDays])).toEqual([
      [0, 0],
      [expect.closeTo(0.1), 4],
      [null, null],
    ]);
    const fun = r2.items.find((i) => i.id === "Fun-item")!;
    expect(fun.buckets[0]).toMatchObject({ accuracy: expect.closeTo(-0.25), timingDays: -1 });
    expect(r2.items.find((i) => i.id === "Salary-item")!.brand?.domain).toBe("acme.com");
  });

  it("AC-22.3 no buckets in the range is empty", () => {
    expect(bucketExecution({ ...INPUT, range: { from: "2027-07-01", to: "2027-07-31" } }).empty).toBe(true);
  });
});

describe("R3 monthly trend and R4 savings (AC-22.1)", () => {
  it("AC-22.1 income, expense and net per month, and the totals", () => {
    const r3 = monthlyTrend(INPUT);
    expect(r3.months).toEqual([
      { month: "2027-01", income: "3000", expense: "1150", net: "1850" },
      { month: "2027-02", income: "3100", expense: "1140", net: "1960" },
    ]);
    expect(r3.totals).toEqual({ income: "6100", expense: "2290", net: "3810" });
  });

  it("AC-22.3 no transactions is empty", () => {
    expect(monthlyTrend({ ...INPUT, allocated: [] }).empty).toBe(true);
  });

  it("AC-22.1 savings rate per month, saved so far, goal attainment and the limits", () => {
    const r4 = savingsAndGoal(INPUT);
    expect(r4.months.map((m) => m.saved)).toEqual(["1850", "3810"]);
    expect(r4.months[0]!.rate).toBeCloseTo(1850 / 3000);
    expect(r4.rate).toBeCloseTo(3810 / 6100);
    expect(r4.goal.attainment).toBeCloseTo(3810 / 2000);
    expect(r4.goal.minIncome).toEqual({ limit: "5000", actual: "6100", met: true });
    expect(r4.goal.maxExpense).toEqual({ limit: "2500", actual: "2290", met: true });
  });

  it("AC-22.1 a month without income has no rate; no limits, no target", () => {
    const r4 = savingsAndGoal({
      budget: budgetOf([], { minIncome: null, maxExpense: null, savingsTarget: "0" }),
      range: INPUT.range,
      allocated: [tx("2027-01-05", "expense", "100")],
    });
    expect(r4.months[0]!.rate).toBeNull();
    expect(r4.rate).toBeNull();
    expect(r4.goal).toMatchObject({ attainment: null, minIncome: null, maxExpense: null });
  });
});

describe("R5 50/30/20 (AC-22.1)", () => {
  it("AC-22.1 shares of income, savings including income not spent, unmapped listed apart", () => {
    const r5 = spendingShare(INPUT);
    expect(r5.base).toBe("income");
    const [needs, wants, savings] = r5.groups;
    expect(needs).toMatchObject({ key: "needs", amount: "2100", target: 0.5 });
    expect(needs!.share).toBeCloseTo(2100 / 6100);
    expect(wants).toMatchObject({ amount: "150" });
    expect(savings).toMatchObject({ amount: "3810" });
    expect(r5.unmapped).toEqual([{ id: "Gifts", name: "Gifts", amount: "40" }]);
  });

  it("AC-22.1 with no income, shares are of spending", () => {
    const budget = budgetOf([category("Rent", "expense", "needs", [bucket(1, "100", "100", 5)])]);
    const r5 = spendingShare({ budget, range: INPUT.range });
    expect(r5.base).toBe("spending");
    expect(r5.groups[0]!.share).toBe(1);
  });
});

describe("R6 cash flow by account (AC-22.1)", () => {
  it("AC-22.1 money in and out, transfers and net per account in the range; idle accounts left out", () => {
    const r6 = cashFlowByAccount(INPUT);
    expect(r6.accounts.map((a) => a.id)).toEqual(["a1", "a2"]);
    expect(r6.accounts[0]).toMatchObject({
      moneyIn: "6100",
      moneyOut: "2100",
      transfersOut: "500",
      net: "3500",
    });
    expect(r6.accounts[1]).toMatchObject({ moneyOut: "190", transfersIn: "500", net: "310" });
    expect(r6.totals).toMatchObject({ moneyIn: "6100", moneyOut: "2290", net: "3810" });
  });
});

describe("R7 money flow (D-111)", () => {
  it("D-111 income → budget → categories, plus what was saved", () => {
    const r7 = moneyFlow(INPUT);
    expect(r7.nodes.map((n) => [n.name, n.role, n.amount])).toEqual([
      ["Salary", "income", "6100"],
      ["Budget", "budget", "6100"],
      ["Rent", "expense", "2100"],
      ["Fun", "expense", "150"],
      ["Gifts", "expense", "40"],
      ["Saved", "saved", "3810"],
    ]);
    expect(r7.links).toEqual([
      { source: 0, target: 1, value: 6100 },
      { source: 1, target: 2, value: 2100 },
      { source: 1, target: 3, value: 150 },
      { source: 1, target: 4, value: 40 },
      { source: 1, target: 5, value: 3810 },
    ]);
  });

  it("D-111 spending more than came in shows the shortfall flowing in", () => {
    const budget = budgetOf([
      category("Salary", "income", null, [bucket(1, "100", "100", 5)]),
      category("Rent", "expense", "needs", [bucket(1, "300", "300", 5)]),
    ]);
    const r7 = moneyFlow({ budget, range: INPUT.range });
    expect(r7.nodes.find((n) => n.role === "shortfall")).toMatchObject({
      name: "From savings",
      amount: "200",
    });
    expect(r7.nodes.find((n) => n.role === "budget")!.amount).toBe("300");
    expect(r7.totals.saved).toBe("-200");
  });

  it("AC-22.3 nothing real is empty", () => {
    expect(moneyFlow({ budget: budgetOf([]), range: INPUT.range }).empty).toBe(true);
  });
});

describe("Export PDF (AC-22.2)", () => {
  const model = (id: (typeof reportIds)[number], input: ReportInput = INPUT) =>
    reportPdfModel({
      id,
      report: buildReport(id, input),
      budgetName: "Household",
      currency: "USD",
      range: input.range,
      locale: "en-US",
      generatedAt: new Date("2027-03-02T15:30:00Z"),
      timeZone: "UTC",
    });

  it("AC-22.2 title, budget, range and generation date", () => {
    const m = model("r3");
    expect(m.title).toBe("R3 Monthly trend");
    expect(m.subtitle).toBe("Household · Jan 1, 2027 - Feb 28, 2027 · USD");
    expect(m.generated).toBe("Generated Mar 2, 2027, 3:30 PM");
  });

  it("AC-22.2 the same figures as on screen, with a chart where the report has one", () => {
    const r3 = model("r3");
    expect(r3.totals).toEqual([
      { label: "Income", value: "$6,100.00" },
      { label: "Expenses", value: "$2,290.00" },
      { label: "Net", value: "+$3,810.00" },
    ]);
    expect(r3.chart?.rows).toEqual([
      { label: "Jan 2027", values: [3000, 1150] },
      { label: "Feb 2027", values: [3100, 1140] },
    ]);
    expect(r3.tables[0]!.rows.at(-1)).toEqual(["Total", "$6,100.00", "$2,290.00", "+$3,810.00"]);
  });

  it("AC-22.2 every report has content; R2 has a table per item with accuracy and timing", () => {
    for (const id of reportIds) {
      const m = model(id);
      expect(m.empty).toBe(false);
      expect(m.totals.length).toBeGreaterThan(0);
      expect(m.tables.length).toBeGreaterThan(0);
    }
    const r2 = model("r2", { ...INPUT, range: { from: "2027-01-01", to: "2027-03-31" } });
    const rent = r2.tables.find((t) => t.title === "Rent item (Rent)")!;
    expect(rent.rows[1]!.slice(5)).toEqual(["+10%", "4 days late"]);
    expect(rent.rows[2]!.slice(5)).toEqual(["Not due", "-"]);
    expect(model("r1").tables[0]!.boldRows).toEqual([0, 2, 4, 6]);
    expect(model("r5").tables).toHaveLength(2);
    expect(model("r7").tables[0]!.rows[0]).toEqual(["Salary -> Budget", "$6,100.00", "100%"]);
  });

  it("AC-22.3 an empty report says so in the PDF", () => {
    const m = model("r3", { ...INPUT, allocated: [] });
    expect(m).toMatchObject({ empty: true, totals: [], chart: null, tables: [] });
  });

  it("AC-22.2 text stays in the PDF fonts' Latin-1 range", () => {
    const m = reportPdfModel({
      id: "r3",
      report: buildReport("r3", INPUT),
      budgetName: "Maison",
      currency: "EUR",
      range: INPUT.range,
      locale: "fr-FR",
      generatedAt: new Date("2027-03-02T15:30:00Z"),
      timeZone: "UTC",
    });
    const text = JSON.stringify(m);
    expect([...text].every((c) => c.charCodeAt(0) <= 0xff || c === "€")).toBe(true);
  });

  it("AC-22.2 a currency symbol the PDF fonts can't draw is written as its code; other text is kept printable", () => {
    const m = reportPdfModel({
      id: "r3",
      report: buildReport("r3", INPUT),
      budgetName: "Hogar 家",
      currency: "INR",
      range: INPUT.range,
      locale: "en-US",
      generatedAt: new Date("2027-03-02T15:30:00Z"),
      timeZone: "UTC",
    });
    expect(m.totals[0]!.value).toBe("INR 6,100.00");
    expect(m.subtitle).toBe("Hogar ? · Jan 1, 2027 - Feb 28, 2027 · INR");
  });

  it("AC-22.2 the file name names the report and the range", () => {
    expect(pdfFileName("r7", { from: "2027-01-01", to: "2027-02-28" })).toBe(
      "budgety-r7-money-flow-2027-01-01-to-2027-02-28.pdf",
    );
  });
});

describe("dashboard (AC-21.1, AC-21.4)", () => {
  it("AC-21.4 the dashboard charts are the monthly trend and expected vs real by category", () => {
    expect(monthlyTrend(INPUT).months).toHaveLength(2);
    expect(
      budgetVsActual(INPUT)
        .categories.filter((c) => c.kind === "expense")
        .map((c) => c.name),
    ).toEqual(["Rent", "Fun", "Gifts"]);
  });

  it("AC-21.1 recent activity merges transactions and finished imports, newest first", () => {
    const t = (id: string, at: string) => ({ id, createdAt: new Date(at) });
    const events = recentActivity(
      [t("t1", "2027-01-01T10:00:00Z"), t("t2", "2027-01-03T10:00:00Z")],
      [{ id: "i1", fileName: "jan.csv", imported: 4, finishedAt: new Date("2027-01-02T10:00:00Z") }],
      2,
    );
    expect(
      events.map((e) => (e.kind === "import" ? e.import.id : e.kind === "agent" ? "a" : e.transaction.id)),
    ).toEqual(["t2", "i1"]);
  });

  it("AC-21.1 recent activity includes agent results with their warning count", () => {
    const agent = (
      agentKind: "analyzer" | "forecast",
      trigger: "weekly" | "on_demand",
      at: string,
      warnings: number | null,
    ) => ({
      agent: agentKind,
      trigger,
      createdAt: new Date(at),
      warnings,
    });
    const events = recentActivity([{ id: "t1", createdAt: new Date("2027-01-01T10:00:00Z") }], [], 3, [
      agent("analyzer", "weekly", "2027-01-05T09:00:00Z", 3),
      agent("forecast", "on_demand", "2027-01-04T09:00:00Z", null),
    ]);
    expect(events.map((e) => e.kind)).toEqual(["agent", "agent", "transaction"]);
    expect(agentActivityText(agent("analyzer", "weekly", "2027-01-05", 3))).toBe(
      "Weekly analysis ready: 3 warnings",
    );
    expect(agentActivityText(agent("analyzer", "on_demand", "2027-01-05", 1))).toBe(
      "Analysis refreshed: 1 warning",
    );
    expect(agentActivityText(agent("forecast", "on_demand", "2027-01-05", null))).toBe("Forecast refreshed");
  });
});

describe("R2 strip scale (D-112)", () => {
  it("D-112 diverging steps: grey within ±2%, three steps each way, dashed when not due", () => {
    expect(accuracyStep(null)).toEqual({ tone: "due", step: 0 });
    expect(accuracyStep(0.015)).toEqual({ tone: "even", step: 0 });
    expect(accuracyStep(-0.05)).toEqual({ tone: "less", step: 1 });
    expect(accuracyStep(0.2)).toEqual({ tone: "more", step: 2 });
    expect(accuracyStep(-1)).toEqual({ tone: "less", step: 3 });
    expect(cellStyle(null)).toEqual({});
    expect(cellStyle(0)).toEqual({ background: "var(--chart-plan)" });
    expect(cellStyle(0.5)).toEqual({ background: "var(--chart-2)" });
    expect(cellStyle(-0.05).background).toContain("var(--chart-3) 35%");
  });

  it("D-112 timing and period labels", () => {
    expect(timingText(null)).toBe("—");
    expect(timingText(0)).toBe("On time");
    expect(timingText(-1)).toBe("1 day early");
    expect(timingText(3)).toBe("3 days late");
    expect(bucketLabel({ periodStart: "2027-02-01", periodEnd: "2027-02-28" }, "en-US")).toBe(
      "February 2027",
    );
    expect(bucketLabel({ periodStart: "2027-02-08", periodEnd: "2027-02-14" }, "en-US")).toBe(
      "Feb 8, 2027 – Feb 14, 2027",
    );
  });
});
