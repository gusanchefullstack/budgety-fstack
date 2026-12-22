// F-13 budget rules: default period (AC-13.2), date limits (AC-13.3 – AC-13.5), goal (AC-13.6). `today` is
// always passed in, as the user's calendar date (their profile timezone), never the server's.
import { addDays, addYears, isIsoDate, maxDate, minDate, parts, type IsoDate } from "./dates";

export const budgetStatuses = ["draft", "active", "closed"] as const;
export type BudgetStatus = (typeof budgetStatuses)[number];
export const budgetStatusLabels: Record<BudgetStatus, string> = {
  draft: "Draft",
  active: "Active",
  closed: "Closed",
};

export const budgetModes = ["manual", "assisted", "automatic"] as const;
export type BudgetMode = (typeof budgetModes)[number];

export const categoryKinds = ["income", "expense"] as const;
export type CategoryKind = (typeof categoryKinds)[number];

export const needsWantsSavings = ["needs", "wants", "savings"] as const;
export type NeedsWantsSavings = (typeof needsWantsSavings)[number];
export const needsWantsSavingsLabels: Record<NeedsWantsSavings, string> = {
  needs: "Needs",
  wants: "Wants",
  savings: "Savings",
};

export const BUDGET_MESSAGES = {
  startInPast: "Start date can't be in the past",
  tooLong: "A budget can't be longer than one year",
  endBeforeStart: "End date must be on or after the start date",
  savingsRequired: "Savings target is required",
  chooseCategory: "Choose a category",
  invalidDate: "Enter a valid date",
  overlaps: (name: string) => `This period overlaps budget ${name}`,
  itemOutside: (name: string) => `${name} falls outside the new dates`,
  currencyLocked: "The base currency can't change once transactions are allocated.",
  // AC-13.15: after deleting a budget.
  deletedUnallocated: (count: number) =>
    count === 1
      ? "Budget deleted. 1 transaction is no longer allocated."
      : `Budget deleted. ${count} transactions are no longer allocated.`,
  // AC-13.14: how many transactions an edit unallocated.
  unallocated: (count: number) =>
    count === 1
      ? "1 transaction fell outside the new buckets and is no longer allocated."
      : `${count} transactions fell outside the new buckets and are no longer allocated.`,
  // D-150: saved transactions placed in the budget when it was created or its plan saved.
  placed: (count: number) =>
    count === 1
      ? "1 saved transaction was placed in this budget."
      : `${count} saved transactions were placed in this budget.`,
} as const;

// AC-13.2 / D-010: before Oct 1 → today to Dec 31; from Oct 1 → next calendar year.
export function defaultBudgetDates(today: IsoDate): { start: IsoDate; end: IsoDate } {
  const { year, month } = parts(today);
  if (month >= 10) return { start: `${year + 1}-01-01`, end: `${year + 1}-12-31` };
  return { start: today, end: `${year}-12-31` };
}

// D-087: at most one year, inclusive (Jan 15 → Jan 14 of the next year).
export function latestEnd(start: IsoDate): IsoDate {
  let anniversary = addYears(start, 1);
  // Feb 29 has no anniversary: the year runs to Feb 28 (anniversary Mar 1).
  if (parts(anniversary).day < parts(start).day) anniversary = addDays(anniversary, 1);
  return addDays(anniversary, -1);
}

export type DateErrors = { startDate?: string[]; endDate?: string[] };

// `startChanged` is false when editing a budget without moving its start (AC-13.3: a started budget can be
// edited as long as its start stays where it is).
export function validateBudgetDates(
  start: string,
  end: string,
  today: IsoDate,
  startChanged = true,
): DateErrors {
  const errors: DateErrors = {};
  if (!isIsoDate(start)) errors.startDate = [BUDGET_MESSAGES.invalidDate];
  if (!isIsoDate(end)) errors.endDate = [BUDGET_MESSAGES.invalidDate];
  if (errors.startDate || errors.endDate) return errors;
  if (startChanged && start < today) errors.startDate = [BUDGET_MESSAGES.startInPast];
  if (end < start) errors.endDate = [BUDGET_MESSAGES.endBeforeStart];
  else if (end > latestEnd(start)) errors.endDate = [BUDGET_MESSAGES.tooLong];
  return errors;
}

export function overlaps(a: { start: IsoDate; end: IsoDate }, b: { start: IsoDate; end: IsoDate }): boolean {
  return a.start <= b.end && b.start <= a.end;
}

// D-090: items that spanned the whole old budget follow the new dates; others are clipped. null = the item
// has no days left inside the new dates.
export function moveItemRange(
  item: { start: IsoDate; end: IsoDate },
  oldBudget: { start: IsoDate; end: IsoDate },
  newBudget: { start: IsoDate; end: IsoDate },
): { start: IsoDate; end: IsoDate } | null {
  const start = item.start === oldBudget.start ? newBudget.start : maxDate(item.start, newBudget.start);
  const end = item.end === oldBudget.end ? newBudget.end : minDate(item.end, newBudget.end);
  return start <= end ? { start, end } : null;
}

// A budget is closed the day after it ends (spec § 6.1); the stored status catches up in the P8 dispatcher.
export function effectiveStatus(status: BudgetStatus, end: IsoDate, today: IsoDate): BudgetStatus {
  return status === "active" && end < today ? "closed" : status;
}
