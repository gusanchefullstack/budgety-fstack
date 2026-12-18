// F-13 form rules for S-10 / S-11: budget details and goal (AC-13.2 – AC-13.6), categories, and items
// (AC-13.7, AC-13.16). Pure: submitted strings in, clean input or field errors out.
import { CURRENCY_REQUIRED, isValidCurrency, parseAmount } from "./entities";
import { MAX_NAME_LENGTH, REQUIRED, type FieldErrors, type FormResult } from "./entityForms";
import { BUDGET_MESSAGES, categoryKinds, needsWantsSavings, validateBudgetDates } from "./budgets";
import type { CategoryKind, NeedsWantsSavings } from "./budgets";
import { frequencies, intervalUnits, type Frequency, type IntervalUnit } from "./buckets";
import { isIsoDate, within, type IsoDate } from "./dates";
import { isUuid } from "./ids";

type Raw = Record<string, string | undefined>;
const text = (raw: Raw, key: string) => (raw[key] ?? "").trim();
const AMOUNT = "Enter an amount like 1234.56";

function name<F extends string>(raw: Raw, key: F, errors: FieldErrors<F>): string {
  const value = text(raw, key);
  if (!value) errors[key] = [REQUIRED];
  else if (value.length > MAX_NAME_LENGTH) errors[key] = [`Use ${MAX_NAME_LENGTH} characters or fewer`];
  return value;
}

function amount<F extends string>(
  raw: Raw,
  key: F,
  currency: string,
  errors: FieldErrors<F>,
  options: { required?: string; positive?: boolean } = {},
): string | null {
  const value = text(raw, key);
  if (!value) {
    if (options.required) errors[key] = [options.required];
    return null;
  }
  const parsed = parseAmount(value, isValidCurrency(currency) ? currency : "USD");
  if (parsed === null || parsed.startsWith("-") || (options.positive && Number(parsed) === 0)) {
    errors[key] = [options.positive ? "Enter an amount greater than 0" : AMOUNT];
    return null;
  }
  return parsed;
}

export const budgetFields = [
  "name",
  "startDate",
  "endDate",
  "baseCurrency",
  "savingsTarget",
  "minIncome",
  "maxExpense",
] as const;
export type BudgetField = (typeof budgetFields)[number];
export type BudgetInput = {
  name: string;
  startDate: IsoDate;
  endDate: IsoDate;
  baseCurrency: string;
  savingsTarget: string;
  minIncome: string | null;
  maxExpense: string | null;
};

// `existingStart` is the saved start when editing (AC-13.3 only checks a start that moves).
export function parseBudgetForm(
  raw: Raw,
  today: IsoDate,
  existingStart?: IsoDate,
): FormResult<BudgetField, BudgetInput> {
  const errors: FieldErrors<BudgetField> = {};
  const budgetName = name(raw, "name", errors);
  const startDate = text(raw, "startDate");
  const endDate = text(raw, "endDate");
  Object.assign(errors, validateBudgetDates(startDate, endDate, today, startDate !== existingStart));
  const baseCurrency = text(raw, "baseCurrency").toUpperCase();
  if (!baseCurrency) errors.baseCurrency = [CURRENCY_REQUIRED];
  else if (!isValidCurrency(baseCurrency)) errors.baseCurrency = ["Choose a valid ISO 4217 currency"];
  const savingsTarget = amount(raw, "savingsTarget", baseCurrency, errors, {
    required: BUDGET_MESSAGES.savingsRequired,
  });
  const minIncome = amount(raw, "minIncome", baseCurrency, errors);
  const maxExpense = amount(raw, "maxExpense", baseCurrency, errors);
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    data: {
      name: budgetName,
      startDate,
      endDate,
      baseCurrency,
      savingsTarget: savingsTarget ?? "0",
      minIncome,
      maxExpense,
    },
  };
}

export const categoryFields = ["name", "kind", "needsWantsSavings"] as const;
export type CategoryField = (typeof categoryFields)[number];
export type CategoryInput = { name: string; kind: CategoryKind; needsWantsSavings: NeedsWantsSavings | null };

export function parseCategoryForm(raw: Raw): FormResult<CategoryField, CategoryInput> {
  const errors: FieldErrors<CategoryField> = {};
  const categoryName = name(raw, "name", errors);
  const kind = text(raw, "kind") as CategoryKind;
  if (!categoryKinds.includes(kind)) errors.kind = ["Choose income or expense"];
  const nws = text(raw, "needsWantsSavings") as NeedsWantsSavings;
  const needs = kind === "expense" && needsWantsSavings.includes(nws) ? nws : null;
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, data: { name: categoryName, kind, needsWantsSavings: needs } };
}

export const itemFields = [
  "name",
  "categoryId",
  "frequency",
  "amount",
  "expectedDate",
  "weekday",
  "dayOfMonth",
  "month",
  "intervalN",
  "intervalUnit",
  "startDate",
  "endDate",
  "counterpartyId",
] as const;
export type ItemField = (typeof itemFields)[number];
export type ItemInput = {
  name: string;
  categoryId: string;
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
  counterpartyId: string | null;
};

function integer(raw: Raw, key: string, min: number, max: number): number | null {
  const value = text(raw, key);
  if (!/^\d+$/.test(value)) return null;
  const n = Number(value);
  return n >= min && n <= max ? n : null;
}

// `budget` gives the item's allowed range (spec rule 4) and the currency for amounts.
export function parseItemForm(
  raw: Raw,
  budget: { startDate: IsoDate; endDate: IsoDate; baseCurrency: string },
): FormResult<ItemField, ItemInput> {
  const errors: FieldErrors<ItemField> = {};
  const itemName = name(raw, "name", errors);
  const categoryId = text(raw, "categoryId");
  if (!isUuid(categoryId)) errors.categoryId = [BUDGET_MESSAGES.chooseCategory];
  const frequency = text(raw, "frequency") as Frequency;
  if (!frequencies.includes(frequency)) errors.frequency = ["Choose how often"];
  const value = amount(raw, "amount", budget.baseCurrency, errors, { required: REQUIRED, positive: true });

  const startDate = text(raw, "startDate") || budget.startDate;
  const endDate = text(raw, "endDate") || budget.endDate;
  if (!isIsoDate(startDate)) errors.startDate = [BUDGET_MESSAGES.invalidDate];
  else if (!within(startDate, budget.startDate, budget.endDate))
    errors.startDate = ["Pick a date inside the budget"];
  if (!isIsoDate(endDate)) errors.endDate = [BUDGET_MESSAGES.invalidDate];
  else if (!within(endDate, budget.startDate, budget.endDate))
    errors.endDate = ["Pick a date inside the budget"];
  else if (!errors.startDate && endDate < startDate) errors.endDate = [BUDGET_MESSAGES.endBeforeStart];

  let expectedDate: IsoDate | null = null;
  let weekday: number | null = null;
  let dayOfMonth: number | null = null;
  let month: number | null = null;
  let intervalN: number | null = null;
  let intervalUnit: IntervalUnit | null = null;
  const dateField = (label: string) => {
    const date = text(raw, "expectedDate");
    if (!isIsoDate(date)) errors.expectedDate = [label];
    else if (!within(date, budget.startDate, budget.endDate))
      errors.expectedDate = ["Pick a date inside the budget"];
    return isIsoDate(date) ? date : null;
  };
  switch (frequency) {
    case "one_time":
      expectedDate = dateField("Choose the date");
      break;
    case "biweekly":
      expectedDate = dateField("Choose the first due date");
      break;
    case "weekly":
      weekday = integer(raw, "weekday", 1, 7);
      if (weekday === null) errors.weekday = ["Choose a day of the week"];
      break;
    case "monthly":
      dayOfMonth = integer(raw, "dayOfMonth", 1, 31);
      if (dayOfMonth === null) errors.dayOfMonth = ["Enter a day from 1 to 31"];
      break;
    case "yearly":
      month = integer(raw, "month", 1, 12);
      if (month === null) errors.month = ["Choose a month"];
      dayOfMonth = integer(raw, "dayOfMonth", 1, 31);
      if (dayOfMonth === null) errors.dayOfMonth = ["Enter a day from 1 to 31"];
      break;
    case "custom": {
      intervalN = integer(raw, "intervalN", 1, 366);
      if (intervalN === null) errors.intervalN = ["Enter a whole number from 1 to 366"];
      const unit = text(raw, "intervalUnit") as IntervalUnit;
      intervalUnit = intervalUnits.includes(unit) ? unit : null;
      if (intervalUnit === null) errors.intervalUnit = ["Choose days, weeks or months"];
      expectedDate = dateField("Choose the first due date");
      break;
    }
  }

  const counterparty = text(raw, "counterpartyId");
  const counterpartyId = counterparty && isUuid(counterparty) ? counterparty : null;
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    data: {
      name: itemName,
      categoryId,
      frequency,
      amount: value ?? "0",
      expectedDate,
      weekday,
      dayOfMonth,
      month,
      intervalN,
      intervalUnit,
      startDate,
      endDate,
      counterpartyId,
    },
  };
}
