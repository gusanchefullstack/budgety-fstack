import { describe, expect, it } from "vitest";
import { applyRule, type CandidateItem } from "@/lib/domain/allocation";
import type { AssistedDraft, AssistedLine } from "@/lib/domain/assistedBudget";
import {
  detailMonthlyCents,
  enoughHistory,
  fromCents,
  historyTree,
  lineAmount,
  lineSchedule,
  monthsDue,
  parseTreeForm,
  shownMonthly,
  toCents,
  treeTotals,
  defaultClass,
} from "@/lib/domain/budgetTree";
import { generateBuckets } from "@/lib/domain/buckets";

const YEAR = { start: "2027-01-01", end: "2027-12-31" };

describe("AC-13.21 AC-13.23 the category's monthly line (D-148)", () => {
  it("is due every month of the period, including a budget that starts mid-month", () => {
    expect(monthsDue(YEAR.start, YEAR.end)).toBe(12);
    expect(monthsDue("2026-12-21", "2027-06-30")).toBe(7);
    const buckets = generateBuckets(lineSchedule("2026-12-21", "2027-01-31", "100"));
    expect(buckets.map((b) => b.expectedAmount)).toEqual(["100", "100"]);
  });

  it("spreads its details over the months and keeps the rest, never below 0", () => {
    const power = { ...lineSchedule(YEAR.start, YEAR.end, "90"), dayOfMonth: 5 };
    const insurance = {
      ...lineSchedule(YEAR.start, YEAR.end, "600"),
      frequency: "yearly" as const,
      month: 3,
    };
    const details = detailMonthlyCents([power, insurance], YEAR.start, YEAR.end);
    expect(details).toBe(9000 + 5000);
    expect(lineAmount("200", details)).toBe("60.00");
    expect(lineAmount("100", details)).toBe("0.00");
  });

  it("shows the typed amount, or the details for budgets made before the tree", () => {
    expect(shownMonthly("250", 9000)).toBe("250");
    expect(shownMonthly(null, 9000)).toBe("90.00");
  });

  it("does money in cents", () => {
    expect(toCents("12.345")).toBe(1235);
    expect(fromCents(-1205)).toBe("-12.05");
  });
});

const line = (extra: Partial<AssistedLine>): AssistedLine => ({
  id: "x",
  kind: "expense",
  entity: { kind: "provider", id: "p", name: "City Power" },
  category: "Utilities",
  frequency: "monthly",
  amount: "90.00",
  occurrences: 6,
  lastDate: "2026-12-05",
  ...extra,
});
const draft = (recurring: AssistedLine[], months = 6): AssistedDraft => ({
  currency: "USD",
  months,
  recurring,
  onceOnly: [],
});

describe("AC-14.1 AC-14.3 From my history (D-149)", () => {
  it("rolls recurring payments up into a monthly amount per category", () => {
    const tree = historyTree(
      draft([
        line({}),
        line({ id: "w", entity: { kind: "provider", id: "q", name: "Water Co" }, amount: "30.00" }),
        line({ id: "g", category: "Supermarkets and groceries", frequency: "weekly", amount: "60.00" }),
        line({ id: "i", category: "Housing", frequency: "yearly", amount: "1200.00" }),
        line({
          id: "s",
          kind: "income",
          entity: { kind: "payor", id: "a", name: "Acme" },
          category: "Employer",
          frequency: "biweekly",
          amount: "1500.00",
        }),
      ]),
    );
    expect(tree).toEqual([
      { kind: "income", name: "Employer", monthly: "3250.00" },
      { kind: "expense", name: "Supermarkets and groceries", monthly: "260.00" },
      { kind: "expense", name: "Utilities", monthly: "120.00" },
      { kind: "expense", name: "Housing", monthly: "100.00" },
    ]);
  });

  it("needs two months and something that repeats; otherwise the Budget Builder drafts it", () => {
    expect(enoughHistory(null)).toBe(false);
    expect(enoughHistory(draft([line({})], 1))).toBe(false);
    expect(enoughHistory(draft([], 6))).toBe(false);
    expect(enoughHistory(draft([line({})], 2))).toBe(true);
  });
});

describe("AC-13.20 the plan form (D-148)", () => {
  const ids = ["c1", "c2"];
  it("reads each amount, an empty one as not set, and a new category per group", () => {
    expect(
      parseTreeForm(
        { "amount.c1": "250", "amount.c2": "", "newName.expense": "Pets", "newAmount.expense": "40.5" },
        ids,
        "USD",
      ),
    ).toEqual({
      ok: true,
      data: {
        amounts: [
          { categoryId: "c1", monthly: "250" },
          { categoryId: "c2", monthly: null },
        ],
        added: [{ kind: "expense", name: "Pets", monthly: "40.5" }],
      },
    });
  });

  it("refuses a negative or unreadable amount and a new amount without a name", () => {
    const result = parseTreeForm({ "amount.c1": "-5", "newAmount.income": "10" }, ids, "USD");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(Object.keys(result.errors).sort()).toEqual(["amount.c1", "newName.income"]);
    }
    expect(parseTreeForm({ "amount.zz": "-5" }, ids, "USD").ok).toBe(true);
  });

  it("totals the plan as you type", () => {
    expect(
      treeTotals([
        { kind: "income", monthly: "3000" },
        { kind: "expense", monthly: "1200.50" },
        { kind: "expense", monthly: "" },
        { kind: "expense", monthly: "abc" },
      ]),
    ).toEqual({ income: "3000.00", expense: "1200.50", left: "1799.50" });
  });
});

const bucketsOf = (id: string) => [{ id: `${id}-b`, periodStart: YEAR.start, periodEnd: YEAR.end }];
const item = (extra: Partial<CandidateItem> & { id: string }): CandidateItem => ({
  name: extra.id,
  kind: "expense",
  payorId: null,
  providerId: null,
  buckets: bucketsOf(extra.id),
  ...extra,
});
const tx = { type: "expense" as const, date: "2027-03-05", payorId: null, providerId: "p1" };

describe("AC-18.1 the category fallback", () => {
  const utilities = item({ id: "u", categoryName: "Utilities", isCategoryLine: true });

  it("goes to the category named like the provider's category when no item is linked", () => {
    expect(applyRule({ ...tx, counterpartyCategory: "utilities " }, [utilities])).toEqual({
      kind: "allocate",
      itemId: "u",
      itemName: "u",
      bucketId: "u-b",
    });
  });

  it("prefers a linked detail, and needs a category line of the same kind", () => {
    const power = item({ id: "power", providerId: "p1", categoryName: "Utilities" });
    expect(applyRule({ ...tx, counterpartyCategory: "Utilities" }, [utilities, power])).toMatchObject({
      itemId: "power",
    });
    const incomeLine = item({ id: "i", kind: "income", categoryName: "Utilities", isCategoryLine: true });
    expect(applyRule({ ...tx, counterpartyCategory: "Utilities" }, [incomeLine])).toEqual({
      kind: "review",
      reason: "no_item",
    });
  });

  it("leaves it for review with no category, another name, or an item that isn't the category's line", () => {
    const plain = item({ id: "p", categoryName: "Utilities" });
    expect(applyRule(tx, [utilities])).toEqual({ kind: "review", reason: "no_item" });
    expect(applyRule({ ...tx, counterpartyCategory: "Housing" }, [utilities])).toEqual({
      kind: "review",
      reason: "no_item",
    });
    expect(applyRule({ ...tx, counterpartyCategory: "Utilities" }, [plain])).toEqual({
      kind: "review",
      reason: "no_item",
    });
  });
});

describe("D-152 a plan category's 50/30/20 class", () => {
  it("starts from the provider category it is named after", () => {
    expect(defaultClass("expense", "Housing")).toBe("needs");
    expect(defaultClass("expense", "hobbies and leisure")).toBe("wants");
    expect(defaultClass("expense", "Pets")).toBeNull();
    expect(defaultClass("income", "Housing")).toBeNull();
  });
});
