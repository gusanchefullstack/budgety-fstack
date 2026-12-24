import { describe, expect, it } from "vitest";
import { parseBudgetForm, parseCategoryForm, parseItemForm } from "@/lib/domain/budgetForms";
import {
  bucketStatus,
  describeSchedule,
  frequencyLabel,
  plannedTotals,
  type CategoryView,
  type ItemView,
} from "@/lib/domain/budgetModel";

const TODAY = "2026-12-17";
const CATEGORY = "00000000-0000-4000-8000-0000000000c1";
const PROVIDER = "00000000-0000-4000-8000-0000000000d1";
const BUDGET = { startDate: "2027-01-01", endDate: "2027-12-31", baseCurrency: "USD" };

const budgetRaw = (extra: Record<string, string> = {}) => ({
  name: "Household 2027",
  startDate: "2027-01-01",
  endDate: "2027-12-31",
  baseCurrency: "usd",
  savingsTarget: "5000",
  ...extra,
});

describe("F-13 budget form", () => {
  it("accepts a valid budget and normalises currency and amounts", () => {
    const result = parseBudgetForm(budgetRaw({ minIncome: "60000", maxExpense: "" }), TODAY);
    expect(result).toEqual({
      ok: true,
      data: {
        name: "Household 2027",
        startDate: "2027-01-01",
        endDate: "2027-12-31",
        baseCurrency: "USD",
        savingsTarget: "5000",
        minIncome: "60000",
        maxExpense: null,
      },
    });
  });

  it("AC-13.6 the savings target is required; other amounts must be valid and not negative", () => {
    const result = parseBudgetForm(
      budgetRaw({ savingsTarget: "", minIncome: "-5", maxExpense: "abc" }),
      TODAY,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.savingsTarget).toEqual(["Savings target is required"]);
    expect(result.errors.minIncome).toBeDefined();
    expect(result.errors.maxExpense).toBeDefined();
  });

  it("AC-13.3 / AC-13.4 date errors, a required name and a valid currency", () => {
    const result = parseBudgetForm(
      budgetRaw({ name: "", startDate: "2026-01-01", endDate: "2027-06-30", baseCurrency: "ZZZ" }),
      TODAY,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.name).toBeDefined();
    expect(result.errors.startDate).toEqual(["Start date can't be in the past"]);
    expect(result.errors.endDate).toEqual(["A budget can't be longer than one year"]);
    expect(result.errors.baseCurrency).toEqual(["Choose a valid ISO 4217 currency"]);
    const missing = parseBudgetForm(budgetRaw({ baseCurrency: "" }), TODAY);
    expect(missing.ok ? null : missing.errors.baseCurrency).toBeDefined();
  });

  it("AC-13.3 editing other fields keeps a start that is already in the past", () => {
    const result = parseBudgetForm(
      budgetRaw({ startDate: "2026-01-01", endDate: "2026-12-31" }),
      TODAY,
      "2026-01-01",
    );
    expect(result.ok).toBe(true);
  });
});

describe("F-13 category form", () => {
  it("keeps the 50/30/20 class only for expenses", () => {
    expect(parseCategoryForm({ name: "Housing", kind: "expense", needsWantsSavings: "needs" })).toEqual({
      ok: true,
      data: { name: "Housing", kind: "expense", needsWantsSavings: "needs" },
    });
    expect(parseCategoryForm({ name: "Salary", kind: "income", needsWantsSavings: "needs" })).toEqual({
      ok: true,
      data: { name: "Salary", kind: "income", needsWantsSavings: null },
    });
  });

  it("requires a name and a kind", () => {
    const result = parseCategoryForm({ name: "", kind: "other" });
    expect(result.ok ? null : Object.keys(result.errors).sort()).toEqual(["kind", "name"]);
  });
});

const itemRaw = (extra: Record<string, string> = {}) => ({
  name: "Rent",
  categoryId: CATEGORY,
  frequency: "monthly",
  amount: "2000",
  dayOfMonth: "1",
  ...extra,
});

describe("F-13 item form", () => {
  it("a monthly item defaults its range to the budget's and keeps the provider", () => {
    const result = parseItemForm(itemRaw({ counterpartyId: PROVIDER }), BUDGET);
    expect(result).toMatchObject({
      ok: true,
      data: {
        frequency: "monthly",
        dayOfMonth: 1,
        amount: "2000",
        startDate: "2027-01-01",
        endDate: "2027-12-31",
        counterpartyId: PROVIDER,
      },
    });
  });

  it("AC-13.7 an item without a category is refused", () => {
    const result = parseItemForm(itemRaw({ categoryId: "" }), BUDGET);
    expect(result.ok ? null : result.errors.categoryId).toEqual(["Choose a category"]);
  });

  it("the amount must be greater than 0 and the frequency known", () => {
    const result = parseItemForm(itemRaw({ amount: "0", frequency: "daily" }), BUDGET);
    expect(result.ok ? null : result.errors.amount).toEqual(["Enter an amount greater than 0"]);
    expect(result.ok ? null : result.errors.frequency).toEqual(["Choose how often"]);
  });

  it("spec rule 4: the item's dates stay inside the budget and in order", () => {
    const outside = parseItemForm(itemRaw({ startDate: "2026-12-01", endDate: "2028-01-01" }), BUDGET);
    expect(outside.ok ? null : outside.errors.startDate).toEqual(["Pick a date inside the budget"]);
    expect(outside.ok ? null : outside.errors.endDate).toEqual(["Pick a date inside the budget"]);
    const reversed = parseItemForm(itemRaw({ startDate: "2027-06-01", endDate: "2027-05-01" }), BUDGET);
    expect(reversed.ok ? null : reversed.errors.endDate).toBeDefined();
    const invalid = parseItemForm(itemRaw({ startDate: "June", endDate: "later" }), BUDGET);
    expect(invalid.ok ? null : Object.keys(invalid.errors).sort()).toEqual(["endDate", "startDate"]);
  });

  it("AC-13.16 each frequency asks for its own schedule fields", () => {
    const errorsFor = (extra: Record<string, string>) => {
      const result = parseItemForm(itemRaw({ dayOfMonth: "", ...extra }), BUDGET);
      return result.ok ? {} : result.errors;
    };
    expect(errorsFor({ frequency: "one_time" }).expectedDate).toEqual(["Choose the date"]);
    expect(errorsFor({ frequency: "biweekly", expectedDate: "2028-01-01" }).expectedDate).toEqual([
      "Pick a date inside the budget",
    ]);
    expect(errorsFor({ frequency: "weekly", weekday: "8" }).weekday).toEqual(["Choose a day of the week"]);
    expect(errorsFor({ frequency: "monthly", dayOfMonth: "32" }).dayOfMonth).toEqual([
      "Enter a day from 1 to 31",
    ]);
    const yearly = errorsFor({ frequency: "yearly", month: "13" });
    expect(yearly.month).toEqual(["Choose a month"]);
    expect(yearly.dayOfMonth).toEqual(["Enter a day from 1 to 31"]);
    const custom = errorsFor({ frequency: "custom", intervalN: "0", intervalUnit: "year" });
    expect(custom.intervalN).toEqual(["Enter a whole number from 1 to 366"]);
    expect(custom.intervalUnit).toEqual(["Choose days, weeks or months"]);
    expect(custom.expectedDate).toEqual(["Choose the first due date"]);
  });

  it("valid weekly, yearly and custom schedules come through", () => {
    expect(parseItemForm(itemRaw({ frequency: "weekly", weekday: "1" }), BUDGET)).toMatchObject({
      ok: true,
      data: { weekday: 1, dayOfMonth: null },
    });
    expect(
      parseItemForm(itemRaw({ frequency: "yearly", month: "6", dayOfMonth: "15" }), BUDGET),
    ).toMatchObject({
      ok: true,
      data: { month: 6, dayOfMonth: 15 },
    });
    expect(
      parseItemForm(
        itemRaw({ frequency: "custom", intervalN: "3", intervalUnit: "month", expectedDate: "2027-02-10" }),
        BUDGET,
      ),
    ).toMatchObject({ ok: true, data: { intervalN: 3, intervalUnit: "month", expectedDate: "2027-02-10" } });
  });
});

const item = (extra: Partial<ItemView>): ItemView => ({
  id: "i",
  categoryId: CATEGORY,
  isCategoryLine: false,
  name: "Item",
  frequency: "monthly",
  amount: "100",
  expectedDate: null,
  weekday: null,
  dayOfMonth: null,
  month: null,
  intervalN: null,
  intervalUnit: null,
  startDate: "2027-01-01",
  endDate: "2027-12-31",
  payorId: null,
  providerId: null,
  counterparty: null,
  buckets: [],
  ...extra,
});

const bucket = (
  expectedAmount: string,
  realAmount = "0",
  periodStart = "2027-01-01",
  periodEnd = "2027-01-31",
) => ({
  id: "b",
  periodStart,
  periodEnd,
  expectedAmount,
  expectedDate: null,
  realAmount,
  realDate: null,
});

describe("F-13 budget display helpers", () => {
  it("describes every schedule in words", () => {
    expect(describeSchedule(item({ frequency: "monthly", dayOfMonth: 1 }), "en-US")).toBe(
      "Monthly on the 1st",
    );
    expect(describeSchedule(item({ frequency: "monthly", dayOfMonth: 22 }), "en-US")).toBe(
      "Monthly on the 22nd",
    );
    expect(describeSchedule(item({ frequency: "monthly", dayOfMonth: 13 }), "en-US")).toBe(
      "Monthly on the 13th",
    );
    expect(describeSchedule(item({ frequency: "weekly", weekday: 6 }), "en-US")).toBe("Weekly on Saturday");
    expect(describeSchedule(item({ frequency: "biweekly", expectedDate: "2027-01-08" }), "en-US")).toBe(
      "Every 2 weeks from Jan 8, 2027",
    );
    expect(describeSchedule(item({ frequency: "one_time", expectedDate: "2027-03-03" }), "en-US")).toBe(
      "One-time on Mar 3, 2027",
    );
    expect(describeSchedule(item({ frequency: "yearly", month: 6, dayOfMonth: 15 }), "en-US")).toBe(
      "Yearly on June 15",
    );
    expect(
      describeSchedule(
        item({ frequency: "custom", intervalN: 3, intervalUnit: "month", expectedDate: "2027-02-10" }),
        "en-US",
      ),
    ).toBe("Every 3 months from Feb 10, 2027");
    expect(
      describeSchedule(
        item({ frequency: "custom", intervalN: 1, intervalUnit: "day", expectedDate: "2027-02-10" }),
        "en-US",
      ),
    ).toBe("Every day from Feb 10, 2027");
    expect(frequencyLabel("biweekly")).toBe("Biweekly");
  });

  it("totals planned income, expenses and savings from the buckets", () => {
    const categories: CategoryView[] = [
      {
        id: "c1",
        name: "Salary",
        kind: "income",
        needsWantsSavings: null,
        monthlyAmount: null,
        items: [item({ buckets: [bucket("3000"), bucket("3000")] })],
      },
      {
        id: "c2",
        name: "Rent",
        kind: "expense",
        needsWantsSavings: "needs",
        monthlyAmount: null,
        items: [item({ buckets: [bucket("2000.5")] })],
      },
    ];
    expect(plannedTotals(categories)).toEqual({ income: "6000", expense: "2000.5", savings: "3999.5" });
  });

  it("past buckets are over (expenses) or short (incomes); current and upcoming by date", () => {
    expect(bucketStatus(bucket("100", "0", "2027-02-01", "2027-02-28"), "expense", "2027-01-15")).toBe(
      "upcoming",
    );
    expect(bucketStatus(bucket("100", "50"), "expense", "2027-01-15")).toBe("current");
    expect(bucketStatus(bucket("100", "120"), "expense", "2027-03-01")).toBe("over");
    expect(bucketStatus(bucket("100", "80"), "expense", "2027-03-01")).toBe("met");
    expect(bucketStatus(bucket("100", "80"), "income", "2027-03-01")).toBe("short");
    expect(bucketStatus(bucket("100", "100"), "income", "2027-03-01")).toBe("met");
  });
});
