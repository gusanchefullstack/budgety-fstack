// PL-02 / D-148 – D-150: the tree-style budget. Each income or expense category holds one monthly amount;
// its details (items with a payor or provider) are part of that amount, and the rest is the category's own
// monthly line, so buckets, allocation and reports keep working on items. Pure: no database here.
import { generateBuckets, type ItemSchedule } from "./buckets";
import type { AssistedDraft, AssistedFrequency } from "./assistedBudget";
import type { CategoryKind, NeedsWantsSavings } from "./budgets";
import type { IsoDate } from "./dates";
import { isValidCurrency, parseAmount } from "./entities";
import { MAX_NAME_LENGTH, REQUIRED } from "./entityForms";
import { PAYOR_CATEGORY_LABELS } from "./entities";
import { CATEGORY_LABELS, type ProviderCategory } from "./providers";

// D-152: the 50/30/20 class a plan category starts with, from the provider category it is named after,
// so the 50/30/20 report and the analysis work without asking. Other names stay unclassified.
const CLASS_BY_CATEGORY: Record<ProviderCategory, NeedsWantsSavings | null> = {
  utilities: "needs",
  healthcare: "needs",
  groceries: "needs",
  telecom: "needs",
  housing: "needs",
  transport: "needs",
  education: "needs",
  entertainment: "wants",
  other: null,
};

export function defaultClass(kind: CategoryKind, name: string): NeedsWantsSavings | null {
  if (kind !== "expense") return null;
  const key = (Object.keys(CATEGORY_LABELS) as ProviderCategory[]).find((k) =>
    sameCategoryName(CATEGORY_LABELS[k], name),
  );
  return key ? CLASS_BY_CATEGORY[key] : null;
}

// ── Money in cents ───────────────────────────────────────────────────────────────────────────────────

export function toCents(amount: string): number {
  return Math.round(Number(amount) * 100);
}

export function fromCents(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(Math.round(cents));
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

// ── The category's own line ──────────────────────────────────────────────────────────────────────────

// Due on the last day of each month, so a budget starting mid-month still plans its first month.
export const LINE_DAY = 31;

export function lineSchedule(
  startDate: IsoDate,
  endDate: IsoDate,
  amount: string,
): ItemSchedule & {
  expectedDate: null;
  weekday: null;
  dayOfMonth: number;
  month: null;
  intervalN: null;
  intervalUnit: null;
} {
  return {
    frequency: "monthly",
    amount,
    startDate,
    endDate,
    expectedDate: null,
    weekday: null,
    dayOfMonth: LINE_DAY,
    month: null,
    intervalN: null,
    intervalUnit: null,
  };
}

// How many months of the period a monthly line is due in (at least 1, so a short budget still divides).
export function monthsDue(startDate: IsoDate, endDate: IsoDate): number {
  const due = generateBuckets(lineSchedule(startDate, endDate, "1")).filter((b) => b.expectedAmount !== "0");
  return Math.max(1, due.length);
}

// What a category's details plan per month: everything they expect over the period, spread over its months.
export function detailMonthlyCents(details: ItemSchedule[], startDate: IsoDate, endDate: IsoDate): number {
  const total = details.reduce(
    (sum, item) =>
      sum + generateBuckets(item).reduce((acc, bucket) => acc + toCents(bucket.expectedAmount), 0),
    0,
  );
  return Math.round(total / monthsDue(startDate, endDate));
}

// D-148 "details are part of it": the line carries what the details leave, never below 0.
export function lineAmount(monthly: string, detailCents: number): string {
  return fromCents(Math.max(0, toCents(monthly) - detailCents));
}

// The amount a category shows: what the user typed, or (budgets made before the tree) its details.
export function shownMonthly(monthlyAmount: string | null, detailCents: number): string {
  return monthlyAmount ?? fromCents(detailCents);
}

// ── Starting a budget (D-149) ────────────────────────────────────────────────────────────────────────

// monthly: null leaves the category without an amount (and so without a line) until the user types one.
export type TreeCategory = { kind: CategoryKind; name: string; monthly: string | null };

// "Start empty": the usual categories, named like payor and provider categories so the fallback finds them.
export const STARTER_CATEGORIES: TreeCategory[] = [
  { kind: "income", name: PAYOR_CATEGORY_LABELS.employer, monthly: null },
  { kind: "expense", name: CATEGORY_LABELS.housing, monthly: null },
  { kind: "expense", name: CATEGORY_LABELS.utilities, monthly: null },
  { kind: "expense", name: CATEGORY_LABELS.groceries, monthly: null },
  { kind: "expense", name: CATEGORY_LABELS.transport, monthly: null },
  { kind: "expense", name: CATEGORY_LABELS.healthcare, monthly: null },
  { kind: "expense", name: CATEGORY_LABELS.telecom, monthly: null },
  { kind: "expense", name: CATEGORY_LABELS.entertainment, monthly: null },
];

const PER_MONTH: Record<Exclude<AssistedFrequency, "one_time">, number> = {
  weekly: 52 / 12,
  biweekly: 26 / 12,
  monthly: 1,
  yearly: 1 / 12,
};

// "From my history": enough history means at least two months and something that repeats; below that the
// Budget Builder (AG-01) drafts the budget instead.
export function enoughHistory(draft: AssistedDraft | null): boolean {
  return draft !== null && draft.months >= 2 && draft.recurring.length > 0;
}

// The recurring payments seen, rolled up into a monthly amount per category (payments seen once are left
// out: they aren't a monthly habit). Income first, then expenses, each largest first.
export function historyTree(draft: AssistedDraft): TreeCategory[] {
  const cents = new Map<string, { kind: CategoryKind; name: string; cents: number }>();
  for (const line of draft.recurring) {
    if (line.frequency === "one_time") continue;
    const key = `${line.kind}:${line.category}`;
    const entry = cents.get(key) ?? { kind: line.kind, name: line.category, cents: 0 };
    entry.cents += toCents(line.amount) * PER_MONTH[line.frequency];
    cents.set(key, entry);
  }
  return [...cents.values()]
    .map((e) => ({ kind: e.kind, name: e.name, cents: Math.round(e.cents) }))
    .sort((a, b) => (a.kind === b.kind ? b.cents - a.cents : a.kind === "income" ? -1 : 1))
    .map(({ kind, name, cents: c }) => ({ kind, name, monthly: fromCents(c) }));
}

// ── The tree form (S-11 "Plan") ──────────────────────────────────────────────────────────────────────

export type TreeInput = {
  // Existing categories: the typed monthly amount, or null when left empty (the category is its details).
  amounts: { categoryId: string; monthly: string | null }[];
  // At most one new category per group.
  added: TreeCategory[];
};

export type TreeErrors = Record<string, string[]>;

const AMOUNT = "Enter a monthly amount like 250 or 99.50";

function monthlyOf(value: string, currency: string): string | null | "invalid" {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = parseAmount(trimmed, isValidCurrency(currency) ? currency : "USD");
  if (parsed === null || parsed.startsWith("-")) return "invalid";
  return parsed;
}

// Fields: `amount.<categoryId>`, and per group `newName.<kind>` / `newAmount.<kind>`.
export function parseTreeForm(
  raw: Record<string, string>,
  categoryIds: string[],
  currency: string,
): { ok: true; data: TreeInput } | { ok: false; errors: TreeErrors } {
  const errors: TreeErrors = {};
  const amounts: TreeInput["amounts"] = [];
  for (const id of categoryIds) {
    const key = `amount.${id}`;
    if (!(key in raw)) continue;
    const monthly = monthlyOf(raw[key] ?? "", currency);
    if (monthly === "invalid") errors[key] = [AMOUNT];
    else amounts.push({ categoryId: id, monthly });
  }
  const added: TreeCategory[] = [];
  for (const kind of ["income", "expense"] as const) {
    const name = (raw[`newName.${kind}`] ?? "").trim();
    const amountText = raw[`newAmount.${kind}`] ?? "";
    if (!name && !amountText.trim()) continue;
    if (!name) errors[`newName.${kind}`] = [REQUIRED];
    else if (name.length > MAX_NAME_LENGTH)
      errors[`newName.${kind}`] = [`Use ${MAX_NAME_LENGTH} characters or fewer`];
    const monthly = monthlyOf(amountText, currency);
    if (monthly === "invalid") errors[`newAmount.${kind}`] = [AMOUNT];
    if (name && name.length <= MAX_NAME_LENGTH && monthly !== "invalid") added.push({ kind, name, monthly });
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, data: { amounts, added } };
}

// Live totals for the editor: monthly income, expenses and what is left.
export function treeTotals(rows: { kind: CategoryKind; monthly: string }[]): {
  income: string;
  expense: string;
  left: string;
} {
  const sum = (kind: CategoryKind) =>
    rows.filter((r) => r.kind === kind).reduce((acc, r) => acc + (toCents(r.monthly || "0") || 0), 0);
  const income = sum("income");
  const expense = sum("expense");
  return { income: fromCents(income), expense: fromCents(expense), left: fromCents(income - expense) };
}

// ── The allocation fallback (PL-02) ──────────────────────────────────────────────────────────────────

// Category names compare trimmed and case-insensitive.
export function sameCategoryName(a: string, b: string): boolean {
  return a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();
}
