// What the budget screens (S-09, S-11) read, as returned by the data layer (lib/data/budgets.ts). The P4
// sample data (D-037) used the same shapes, so wiring the real data changed no component.
import { frequencyLabels, sumAmounts, type Frequency, type IntervalUnit } from "./buckets";
import type { BudgetMode, BudgetStatus, CategoryKind, NeedsWantsSavings } from "./budgets";
import { formatDate, type IsoDate } from "./dates";
import { oneOf, type ListSpec } from "./listQuery";
import { isValidCurrency } from "./entities";

export type BucketView = {
  id: string;
  periodStart: IsoDate;
  periodEnd: IsoDate;
  expectedAmount: string;
  expectedDate: IsoDate | null;
  realAmount: string;
  realDate: IsoDate | null;
};

export type ItemView = {
  id: string;
  categoryId: string;
  name: string;
  frequency: Frequency;
  amount: string;
  expectedDate: IsoDate | null;
  weekday: number | null;
  dayOfMonth: number | null;
  month: number | null;
  intervalN: number | null;
  intervalUnit: IntervalUnit | null;
  startDate: IsoDate;
  endDate: IsoDate;
  payorId: string | null;
  providerId: string | null;
  counterparty: { name: string; domain: string | null } | null;
  // D-148: the category's own monthly line (the rest of its amount), not a detail.
  isCategoryLine: boolean;
  buckets: BucketView[];
};

export type CategoryView = {
  id: string;
  name: string;
  kind: CategoryKind;
  needsWantsSavings: NeedsWantsSavings | null;
  // D-148: the monthly amount typed for the category (details included), or null when it is just its details.
  monthlyAmount: string | null;
  items: ItemView[];
};

export type BudgetSummary = {
  id: string;
  name: string;
  baseCurrency: string;
  startDate: IsoDate;
  endDate: IsoDate;
  status: BudgetStatus;
  mode: BudgetMode;
  savingsTarget: string;
  plannedIncome: string;
  plannedExpense: string;
  itemCount: number;
  createdAt: Date;
};

export type BudgetDetail = BudgetSummary & {
  minIncome: string | null;
  maxExpense: string | null;
  categories: CategoryView[];
  // AC-15.1: the Budget Builder's summary and a rationale per category id (Automatic budgets only).
  rationale?: { summary: string; categories: Record<string, string> } | null;
};

// F-12 for S-09.
export const budgetListSpec = {
  sorts: ["start", "name", "created"],
  defaultSort: "start",
  defaultDir: "desc",
  filters: { status: oneOf(["active", "closed", "draft"]), currency: isValidCurrency },
} as const satisfies ListSpec;
export type BudgetListSpec = typeof budgetListSpec;

export function plannedTotals(categories: CategoryView[]): {
  income: string;
  expense: string;
  savings: string;
} {
  const total = (kind: CategoryKind) =>
    sumAmounts(
      categories
        .filter((category) => category.kind === kind)
        .flatMap((category) => category.items.flatMap((item) => item.buckets.map((b) => b.expectedAmount))),
    );
  const income = total("income");
  const expense = total("expense");
  return { income, expense, savings: sumAmounts([income, `-${expense}`]) };
}

export const WEEKDAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const;

function ordinal(day: number): string {
  const suffix = day % 100 >= 11 && day % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][day % 10] ?? "th");
  return `${day}${suffix}`;
}

const unitWords: Record<IntervalUnit, [string, string]> = {
  day: ["day", "days"],
  week: ["week", "weeks"],
  month: ["month", "months"],
};

// "Monthly on the 1st", "Every 2 weeks from Jan 8, 2027", …
export function describeSchedule(item: ItemView, locale: string): string {
  const date = (value: IsoDate | null) => (value ? formatDate(value, locale) : "");
  switch (item.frequency) {
    case "one_time":
      return `One-time on ${date(item.expectedDate)}`;
    case "weekly":
      return `Weekly on ${WEEKDAYS[(item.weekday ?? 1) - 1]}`;
    case "biweekly":
      return `Every 2 weeks from ${date(item.expectedDate)}`;
    case "monthly":
      return `Monthly on the ${ordinal(item.dayOfMonth ?? 1)}`;
    case "yearly": {
      const label = new Intl.DateTimeFormat(locale, {
        month: "long",
        day: "numeric",
        timeZone: "UTC",
      }).format(new Date(Date.UTC(2000, (item.month ?? 1) - 1, item.dayOfMonth ?? 1)));
      return `Yearly on ${label}`;
    }
    case "custom": {
      const n = item.intervalN ?? 1;
      const [one, many] = unitWords[item.intervalUnit ?? "month"];
      return `Every ${n === 1 ? one : `${n} ${many}`} from ${date(item.expectedDate)}`;
    }
  }
}

export function frequencyLabel(frequency: Frequency): string {
  return frequencyLabels[frequency];
}

export type BucketStatus = "upcoming" | "current" | "met" | "over" | "short";
export const bucketStatusLabels: Record<BucketStatus, string> = {
  upcoming: "Upcoming",
  current: "Current",
  met: "On plan",
  over: "Over",
  short: "Short",
};

function compare(a: string, b: string): number {
  const diff = sumAmounts([a, b.startsWith("-") ? b.slice(1) : `-${b}`]);
  return diff === "0" ? 0 : diff.startsWith("-") ? -1 : 1;
}

// Past buckets: an expense over plan is "Over", an income under plan is "Short", anything else "On plan".
export function bucketStatus(bucket: BucketView, kind: CategoryKind, today: IsoDate): BucketStatus {
  if (bucket.periodStart > today) return "upcoming";
  if (bucket.periodEnd >= today) return "current";
  const diff = compare(bucket.realAmount, bucket.expectedAmount);
  if (kind === "expense" && diff > 0) return "over";
  if (kind === "income" && diff < 0) return "short";
  return "met";
}
