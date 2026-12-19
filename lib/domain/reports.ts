// F-22 reports R1–R6 and the dashboard charts (AC-21.4): pure functions over the budget (its buckets, as on
// the dashboard, D-058) and the transactions in the range. Every amount is in the budget's base currency.
import { sumAmounts } from "./buckets";
import type { BudgetDetail, CategoryView } from "./budgetModel";
import { needsWantsSavingsLabels, type CategoryKind, type NeedsWantsSavings } from "./budgets";
import { daysBetween, isIsoDate, maxDate, minDate, type IsoDate } from "./dates";

export const reportIds = ["r1", "r2", "r3", "r4", "r5", "r6", "r7"] as const;
export type ReportId = (typeof reportIds)[number];

export const REPORTS: Record<ReportId, { code: Uppercase<ReportId>; title: string; description: string }> = {
  r1: {
    code: "R1",
    title: "Budget vs actual",
    description: "Expected and real amounts by category and item.",
  },
  r2: {
    code: "R2",
    title: "Bucket execution",
    description: "Each bucket's expected and real amount and date, and how far off they were.",
  },
  r3: { code: "R3", title: "Monthly trend", description: "Income and expenses month by month." },
  r4: {
    code: "R4",
    title: "Savings and goal",
    description: "How much of your income you kept each month, and progress towards the goal.",
  },
  r5: {
    code: "R5",
    title: "50/30/20 split",
    description: "Spending on needs, wants and savings, against the 50/30/20 rule.",
  },
  r6: { code: "R6", title: "Cash flow by account", description: "Money in and out of each account." },
  r7: {
    code: "R7",
    title: "Money flow",
    description:
      "Where your money came from and where it went: income into the budget, out to each category.",
  },
};

export const NO_DATA = "No data for this period";

export type ReportRange = { from: IsoDate; to: IsoDate };

// A transaction in the range. `base` is its amount in the budget's base currency (positive): the stored
// base amount when it is allocated, else converted by the data layer.
export type ReportTransaction = {
  date: IsoDate;
  type: "income" | "expense" | "transfer";
  base: string;
  accountId: string;
  toAccountId: string | null;
};

export type ReportInput = {
  budget: BudgetDetail;
  range: ReportRange;
  today: IsoDate;
  // R3/R4: income and expenses allocated to this budget, so they agree with the dashboard and R1 (D-058).
  allocated: ReportTransaction[];
  // R6: every confirmed movement of the user's accounts, allocated or not, transfers included.
  flows: ReportTransaction[];
  accounts: { id: string; name: string; institution: string | null; domain: string | null }[];
};

const neg = (amount: string) =>
  amount.startsWith("-") ? amount.slice(1) : amount === "0" ? "0" : `-${amount}`;
const minus = (a: string, b: string) => sumAmounts([a, neg(b)]);
const isZero = (amount: string) => Number(amount) === 0;
const inRange = (date: IsoDate, range: ReportRange) => date >= range.from && date <= range.to;

// The range a report covers: the requested one clipped to the budget, else the budget so far (start →
// today); a budget that hasn't started yet defaults to its whole period, so its plan still shows.
export function defaultRangeEnd(budget: { startDate: IsoDate; endDate: IsoDate }, today: IsoDate): IsoDate {
  return today < budget.startDate ? budget.endDate : minDate(budget.endDate, today);
}

export function reportRange(
  budget: { startDate: IsoDate; endDate: IsoDate },
  today: IsoDate,
  requested: { from?: string; to?: string },
): ReportRange {
  const defaultTo = defaultRangeEnd(budget, today);
  let from = requested.from && isIsoDate(requested.from) ? requested.from : budget.startDate;
  let to = requested.to && isIsoDate(requested.to) ? requested.to : defaultTo;
  from = maxDate(from, budget.startDate);
  to = minDate(to, budget.endDate);
  if (to < from) [from, to] = [to, from];
  return { from: maxDate(from, budget.startDate), to: minDate(to, budget.endDate) };
}

// A bucket belongs to the range its period starts in.
function bucketsIn(input: Pick<ReportInput, "budget" | "range">) {
  return input.budget.categories.map((category) => ({
    category,
    items: category.items.map((item) => ({
      item,
      buckets: item.buckets.filter((b) => inRange(b.periodStart, input.range)),
    })),
  }));
}

// ── R1 Budget vs actual ─────────────────────────────────────────────────────────────────────────────

export type PlanLine = { name: string; expected: string; real: string; difference: string };
// What the brand icon needs: an item's payor or provider, an account's institution (D-062, D-084).
export type Brand = { name: string; domain: string | null; brand?: string | null };
export type R1 = {
  kind: "r1";
  empty: boolean;
  categories: (PlanLine & {
    id: string;
    kind: CategoryKind;
    items: (PlanLine & { id: string; brand: Brand | null })[];
  })[];
  totals: Record<CategoryKind, PlanLine>;
};

export function budgetVsActual(input: Pick<ReportInput, "budget" | "range">): R1 {
  const categories = bucketsIn(input).map(({ category, items }) => {
    const lines = items.map(({ item, buckets }) => {
      const expected = sumAmounts(buckets.map((b) => b.expectedAmount));
      const real = sumAmounts(buckets.map((b) => b.realAmount));
      return {
        id: item.id,
        name: item.name,
        brand: item.counterparty,
        expected,
        real,
        difference: minus(real, expected),
        count: buckets.length,
      };
    });
    const expected = sumAmounts(lines.map((l) => l.expected));
    const real = sumAmounts(lines.map((l) => l.real));
    return {
      id: category.id,
      kind: category.kind,
      name: category.name,
      expected,
      real,
      difference: minus(real, expected),
      items: lines
        .filter((l) => l.count > 0)
        .map((l) => ({
          id: l.id,
          name: l.name,
          brand: l.brand,
          expected: l.expected,
          real: l.real,
          difference: l.difference,
        })),
    };
  });
  const total = (kind: CategoryKind): PlanLine => {
    const of = categories.filter((c) => c.kind === kind);
    const expected = sumAmounts(of.map((c) => c.expected));
    const real = sumAmounts(of.map((c) => c.real));
    return {
      name: kind === "income" ? "Income" : "Expenses",
      expected,
      real,
      difference: minus(real, expected),
    };
  };
  const kept = categories.filter((c) => c.items.length > 0);
  return {
    kind: "r1",
    empty: kept.every((c) => isZero(c.expected) && isZero(c.real)),
    categories: kept,
    totals: { income: total("income"), expense: total("expense") },
  };
}

// ── R2 Bucket execution (AC-22.4) ───────────────────────────────────────────────────────────────────

export type BucketExecution = {
  id: string;
  periodStart: IsoDate;
  periodEnd: IsoDate;
  expected: string;
  expectedDate: IsoDate | null;
  real: string;
  realDate: IsoDate | null;
  // Nothing paid yet, and its period hasn't started or its expected date is still ahead.
  notDue: boolean;
  // (real − expected) / expected; null while not due, or when nothing was expected (no measure).
  accuracy: number | null;
  // real date − expected date, in days (negative = early); null while either is missing.
  timingDays: number | null;
};

export type R2 = {
  kind: "r2";
  empty: boolean;
  items: {
    id: string;
    name: string;
    brand: Brand | null;
    category: string;
    kind: CategoryKind;
    buckets: BucketExecution[];
  }[];
};

export function amountAccuracy(expected: string, real: string): number | null {
  const e = Number(expected);
  if (!(e > 0)) return null;
  return (Number(real) - e) / e;
}

export function timingDeviation(expectedDate: IsoDate | null, realDate: IsoDate | null): number | null {
  return expectedDate && realDate ? daysBetween(expectedDate, realDate) : null;
}

export function notDue(
  b: { periodStart: IsoDate; expectedDate: IsoDate | null; realAmount: string },
  today: IsoDate,
): boolean {
  // Something paid is measured, even ahead of its period (rent paid early); nothing paid is "not due"
  // until its period starts and, when it has one, its expected date has come.
  if (!isZero(b.realAmount)) return false;
  return b.periodStart > today || (b.expectedDate !== null && b.expectedDate > today);
}

export function bucketExecution(input: Pick<ReportInput, "budget" | "range" | "today">): R2 {
  const items = bucketsIn(input).flatMap(({ category, items: list }) =>
    list
      .filter(({ buckets }) => buckets.length > 0)
      .map(({ item, buckets }) => ({
        id: item.id,
        name: item.name,
        brand: item.counterparty,
        category: category.name,
        kind: category.kind,
        buckets: buckets.map((b) => ({
          id: b.id,
          periodStart: b.periodStart,
          periodEnd: b.periodEnd,
          expected: b.expectedAmount,
          expectedDate: b.expectedDate,
          real: b.realAmount,
          realDate: b.realDate,
          notDue: notDue(b, input.today),
          accuracy: notDue(b, input.today) ? null : amountAccuracy(b.expectedAmount, b.realAmount),
          timingDays: timingDeviation(b.expectedDate, b.realDate),
        })),
      })),
  );
  return { kind: "r2", empty: items.length === 0, items };
}

// ── R3 Monthly trend and R4 savings ─────────────────────────────────────────────────────────────────

export type MonthFigures = { month: string; income: string; expense: string; net: string };

export function monthsOf(range: ReportRange): string[] {
  const months: string[] = [];
  let [y, m] = range.from.split("-").map(Number) as [number, number];
  const [ty, tm] = range.to.split("-").map(Number) as [number, number];
  while (y < ty || (y === ty && m <= tm)) {
    months.push(`${y}-${String(m).padStart(2, "0")}`);
    m++;
    if (m > 12) [y, m] = [y + 1, 1];
  }
  return months;
}

export type R3 = { kind: "r3"; empty: boolean; months: MonthFigures[]; totals: Omit<MonthFigures, "month"> };

export function monthlyTrend(input: Pick<ReportInput, "range" | "allocated">): R3 {
  const months = monthsOf(input.range).map((month) => {
    const of = input.allocated.filter((t) => t.date.startsWith(month) && inRange(t.date, input.range));
    const income = sumAmounts(of.filter((t) => t.type === "income").map((t) => t.base));
    const expense = sumAmounts(of.filter((t) => t.type === "expense").map((t) => t.base));
    return { month, income, expense, net: minus(income, expense) };
  });
  const income = sumAmounts(months.map((m) => m.income));
  const expense = sumAmounts(months.map((m) => m.expense));
  return {
    kind: "r3",
    empty: isZero(income) && isZero(expense),
    months,
    totals: { income, expense, net: minus(income, expense) },
  };
}

export type R4 = {
  kind: "r4";
  empty: boolean;
  // rate = net / income; null in a month without income.
  months: (MonthFigures & { rate: number | null; saved: string })[];
  rate: number | null;
  goal: {
    target: string;
    saved: string;
    attainment: number | null;
    minIncome: { limit: string; actual: string; met: boolean } | null;
    maxExpense: { limit: string; actual: string; met: boolean } | null;
  };
};

export function savingsAndGoal(input: Pick<ReportInput, "budget" | "range" | "allocated">): R4 {
  const trend = monthlyTrend(input);
  let saved = "0";
  const months = trend.months.map((m) => {
    saved = sumAmounts([saved, m.net]);
    const income = Number(m.income);
    return { ...m, saved, rate: income > 0 ? Number(m.net) / income : null };
  });
  const { income, expense, net } = trend.totals;
  const target = input.budget.savingsTarget;
  return {
    kind: "r4",
    empty: trend.empty,
    months,
    rate: Number(income) > 0 ? Number(net) / Number(income) : null,
    goal: {
      target,
      saved: net,
      attainment: Number(target) > 0 ? Number(net) / Number(target) : null,
      minIncome: input.budget.minIncome
        ? {
            limit: input.budget.minIncome,
            actual: income,
            met: Number(income) >= Number(input.budget.minIncome),
          }
        : null,
      maxExpense: input.budget.maxExpense
        ? {
            limit: input.budget.maxExpense,
            actual: expense,
            met: Number(expense) <= Number(input.budget.maxExpense),
          }
        : null,
    },
  };
}

// ── R5 50/30/20 ─────────────────────────────────────────────────────────────────────────────────────

export const RULE_503020: Record<NeedsWantsSavings, number> = { needs: 0.5, wants: 0.3, savings: 0.2 };

export type R5 = {
  kind: "r5";
  empty: boolean;
  // Shares of real income in the range (of real spending when there was no income).
  base: "income" | "spending";
  total: string;
  groups: { key: NeedsWantsSavings; label: string; amount: string; share: number; target: number }[];
  // Expense categories without a needs/wants/savings mapping; left out of the shares.
  unmapped: { id: string; name: string; amount: string }[];
};

// Savings = spending mapped to savings plus income not spent.
export function spendingShare(input: Pick<ReportInput, "budget" | "range">): R5 {
  const r1 = budgetVsActual(input);
  const byId = new Map<string, CategoryView>(input.budget.categories.map((c) => [c.id, c]));
  const expenses = r1.categories.filter((c) => c.kind === "expense");
  const of = (key: NeedsWantsSavings) =>
    sumAmounts(expenses.filter((c) => byId.get(c.id)?.needsWantsSavings === key).map((c) => c.real));
  const income = r1.totals.income.real;
  const leftover = Math.max(0, Number(income) - Number(r1.totals.expense.real));
  const amounts = {
    needs: of("needs"),
    wants: of("wants"),
    savings: sumAmounts([of("savings"), leftover.toFixed(2)]),
  };
  const spending = sumAmounts([amounts.needs, amounts.wants, amounts.savings]);
  const base = Number(income) > 0 ? "income" : "spending";
  const total = base === "income" ? income : spending;
  return {
    kind: "r5",
    empty: isZero(income) && isZero(r1.totals.expense.real),
    base,
    total,
    groups: (["needs", "wants", "savings"] as const).map((key) => ({
      key,
      label: needsWantsSavingsLabels[key],
      amount: amounts[key],
      share: Number(total) > 0 ? Number(amounts[key]) / Number(total) : 0,
      target: RULE_503020[key],
    })),
    unmapped: expenses
      .filter((c) => !byId.get(c.id)?.needsWantsSavings && !isZero(c.real))
      .map((c) => ({ id: c.id, name: c.name, amount: c.real })),
  };
}

// ── R6 Cash flow by account ─────────────────────────────────────────────────────────────────────────

export type AccountFlow = {
  id: string;
  name: string;
  institution: string | null;
  domain: string | null;
  moneyIn: string;
  moneyOut: string;
  transfersIn: string;
  transfersOut: string;
  net: string;
};
export type R6 = {
  kind: "r6";
  empty: boolean;
  accounts: AccountFlow[];
  totals: Omit<AccountFlow, "id" | "name" | "institution" | "domain">;
};

export function cashFlowByAccount(input: Pick<ReportInput, "range" | "flows" | "accounts">): R6 {
  const txs = input.flows.filter((t) => inRange(t.date, input.range));
  const accounts = input.accounts
    .map((account) => {
      const sum = (pick: (t: ReportTransaction) => boolean) =>
        sumAmounts(txs.filter(pick).map((t) => t.base));
      const moneyIn = sum((t) => t.type === "income" && t.accountId === account.id);
      const moneyOut = sum((t) => t.type === "expense" && t.accountId === account.id);
      const transfersIn = sum((t) => t.type === "transfer" && t.toAccountId === account.id);
      const transfersOut = sum((t) => t.type === "transfer" && t.accountId === account.id);
      return {
        id: account.id,
        name: account.name,
        institution: account.institution,
        domain: account.domain,
        moneyIn,
        moneyOut,
        transfersIn,
        transfersOut,
        net: sumAmounts([moneyIn, transfersIn, neg(moneyOut), neg(transfersOut)]),
      };
    })
    .filter((a) => [a.moneyIn, a.moneyOut, a.transfersIn, a.transfersOut].some((v) => !isZero(v)));
  const total = (key: keyof Omit<AccountFlow, "id" | "name" | "institution" | "domain">) =>
    sumAmounts(accounts.map((a) => a[key]));
  return {
    kind: "r6",
    empty: accounts.length === 0,
    accounts,
    totals: {
      moneyIn: total("moneyIn"),
      moneyOut: total("moneyOut"),
      transfersIn: total("transfersIn"),
      transfersOut: total("transfersOut"),
      net: total("net"),
    },
  };
}

// ── R7 Money flow (D-111) ───────────────────────────────────────────────────────────────────────────

export type FlowRole = "income" | "budget" | "expense" | "saved" | "shortfall";
export type FlowNode = { name: string; role: FlowRole; amount: string };
export type R7 = {
  kind: "r7";
  empty: boolean;
  // Sankey data: income categories → the budget → expense categories, plus what was saved (or, when more
  // was spent than earned, the shortfall flowing in). Real amounts in the range, as in R1.
  nodes: FlowNode[];
  links: { source: number; target: number; value: number }[];
  totals: { income: string; expense: string; saved: string };
};

export function moneyFlow(input: Pick<ReportInput, "budget" | "range">): R7 {
  const r1 = budgetVsActual(input);
  const positive = (kind: CategoryKind) =>
    r1.categories
      .filter((c) => c.kind === kind && Number(c.real) > 0)
      .sort((a, b) => Number(b.real) - Number(a.real));
  const income = r1.totals.income.real;
  const expense = r1.totals.expense.real;
  const saved = minus(income, expense);
  const nodes: FlowNode[] = [];
  const links: R7["links"] = [];
  const add = (node: FlowNode) => nodes.push(node) - 1;
  const sources = positive("income").map((c) => ({
    index: add({ name: c.name, role: "income", amount: c.real }),
    amount: c.real,
  }));
  if (Number(saved) < 0)
    sources.push({
      index: add({ name: "From savings", role: "shortfall", amount: neg(saved) }),
      amount: neg(saved),
    });
  const budgetNode = add({ name: "Budget", role: "budget", amount: Number(saved) < 0 ? expense : income });
  for (const s of sources) links.push({ source: s.index, target: budgetNode, value: Number(s.amount) });
  for (const c of positive("expense"))
    links.push({
      source: budgetNode,
      target: add({ name: c.name, role: "expense", amount: c.real }),
      value: Number(c.real),
    });
  if (Number(saved) > 0)
    links.push({
      source: budgetNode,
      target: add({ name: "Saved", role: "saved", amount: saved }),
      value: Number(saved),
    });
  return { kind: "r7", empty: links.length === 0, nodes, links, totals: { income, expense, saved } };
}

export type Report = R1 | R2 | R3 | R4 | R5 | R6 | R7;

export function buildReport(id: ReportId, input: ReportInput): Report {
  switch (id) {
    case "r1":
      return budgetVsActual(input);
    case "r2":
      return bucketExecution(input);
    case "r3":
      return monthlyTrend(input);
    case "r4":
      return savingsAndGoal(input);
    case "r5":
      return spendingShare(input);
    case "r6":
      return cashFlowByAccount(input);
    case "r7":
      return moneyFlow(input);
  }
}

export function isReportId(value: unknown): value is ReportId {
  return typeof value === "string" && (reportIds as readonly string[]).includes(value);
}
