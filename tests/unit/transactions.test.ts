import { describe, expect, it } from "vitest";
import {
  applyRule,
  linkedItems,
  manualTarget,
  type CandidateItem,
  type RuleInput,
} from "@/lib/domain/allocation";
import type { BucketView, BudgetDetail, CategoryView, ItemView } from "@/lib/domain/budgetModel";
import { generateBuckets } from "@/lib/domain/buckets";
import { LINE_DAY } from "@/lib/domain/budgetTree";
import { dashboardBudget, dashboardFigures, OVER_BUDGET_LIMIT } from "@/lib/domain/dashboard";
import { budgetVsActual, reportRange } from "@/lib/domain/reports";
import { convert, multiplyAmount, pickRate } from "@/lib/domain/fx";
import {
  cleanReceiptFields,
  isOwnReceiptPath,
  isReadable,
  matchProvider,
  mediaTypeOfPath,
  normalizeMerchant,
  RECEIPT_FILE_MESSAGE,
  RECEIPT_MAX_BYTES,
  receiptPrefix,
  receiptType,
  validateReceipt,
} from "@/lib/domain/receipts";
import {
  balanceDeltas,
  canEdit,
  canReverse,
  invertDeltas,
  mergeDeltas,
  parseTab,
  parseTransactionForm,
  signed,
  statusLabel,
  TRANSACTION_MESSAGES,
  transactionTitle,
  type BalanceSource,
} from "@/lib/domain/transactions";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const P = "33333333-3333-4333-8333-333333333333";

describe("F-16 transaction form (AC-16.2)", () => {
  const base = {
    type: "expense",
    date: "2027-03-05",
    amount: "12.50",
    currency: "usd",
    accountId: A,
    providerId: P,
  };

  it("AC-16.2 accepts a complete expense and normalizes the currency", () => {
    const result = parseTransactionForm(base);
    expect(result).toEqual({
      ok: true,
      data: {
        type: "expense",
        date: "2027-03-05",
        amount: "12.50",
        currency: "USD",
        description: "",
        accountId: A,
        toAccountId: null,
        payorId: null,
        providerId: P,
      },
    });
  });

  it("AC-16.2 requires type, date, amount > 0, currency and account", () => {
    const result = parseTransactionForm({ type: "gift", amount: "0", currency: "ZZZ", date: "2027-02-30" });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(Object.keys(result.errors).sort()).toEqual(["accountId", "amount", "currency", "date", "type"]);
    expect(parseTransactionForm({ ...base, amount: "-3" })).toMatchObject({
      ok: false,
      errors: { amount: expect.any(Array) },
    });
    expect(parseTransactionForm({ ...base, amount: "" })).toMatchObject({
      ok: false,
      errors: { amount: expect.any(Array) },
    });
    expect(parseTransactionForm({ ...base, date: "" })).toMatchObject({
      ok: false,
      errors: { date: expect.any(Array) },
    });
    expect(parseTransactionForm({ ...base, currency: "" })).toMatchObject({
      ok: false,
      errors: { currency: expect.any(Array) },
    });
    expect(parseTransactionForm({ ...base, description: "x".repeat(201) })).toMatchObject({
      ok: false,
      errors: { description: expect.any(Array) },
    });
  });

  it("AC-16.2 asks for the counterparty or target account that the type needs", () => {
    expect(parseTransactionForm({ ...base, providerId: "" })).toMatchObject({
      ok: false,
      errors: { providerId: [TRANSACTION_MESSAGES.chooseProvider] },
    });
    expect(parseTransactionForm({ ...base, type: "income" })).toMatchObject({
      ok: false,
      errors: { payorId: [TRANSACTION_MESSAGES.choosePayor] },
    });
    expect(parseTransactionForm({ ...base, type: "income", payorId: P })).toMatchObject({
      ok: true,
      data: { payorId: P, providerId: null },
    });
    expect(parseTransactionForm({ ...base, type: "transfer" })).toMatchObject({
      ok: false,
      errors: { toAccountId: [TRANSACTION_MESSAGES.chooseToAccount] },
    });
    expect(parseTransactionForm({ ...base, type: "transfer", toAccountId: A })).toMatchObject({
      ok: false,
      errors: { toAccountId: [TRANSACTION_MESSAGES.sameAccount] },
    });
    expect(parseTransactionForm({ ...base, type: "transfer", toAccountId: B })).toMatchObject({
      ok: true,
      data: { toAccountId: B, providerId: null },
    });
  });
});

describe("F-16 lifecycle (AC-16.3, AC-16.4)", () => {
  const tx = (
    status: "pending" | "confirmed" | "allocated",
    reversalOfId: string | null = null,
    reversedById: string | null = null,
  ) => ({
    status,
    reversalOfId,
    reversedById,
  });

  it("AC-16.3 only unallocated transactions outside a reversal pair can be edited or deleted", () => {
    expect(canEdit(tx("confirmed"))).toBe(true);
    expect(canEdit(tx("pending"))).toBe(true);
    expect(canEdit(tx("allocated"))).toBe(false);
    expect(canEdit(tx("confirmed", A))).toBe(false);
    expect(canEdit(tx("confirmed", null, A))).toBe(false);
  });

  it("AC-16.4 only an allocated, unreversed original can be reversed", () => {
    expect(canReverse(tx("allocated"))).toBe(true);
    expect(canReverse(tx("confirmed"))).toBe(false);
    expect(canReverse(tx("allocated", A))).toBe(false);
    expect(canReverse(tx("allocated", null, A))).toBe(false);
    expect(signed("10.5", true)).toBe("-10.5");
    expect(signed("10.5", false)).toBe("10.5");
  });
});

describe("balances (AC-16.6, AC-16.8, D-094)", () => {
  const src = (extra: Partial<BalanceSource>): BalanceSource => ({
    type: "expense",
    status: "confirmed",
    accountId: A,
    toAccountId: null,
    accountAmount: "100",
    toAccountAmount: null,
    isReversal: false,
    ...extra,
  });

  it("AC-16.8 income adds, expense subtracts, a reversal does the opposite", () => {
    expect(balanceDeltas(src({ type: "income" }))).toEqual([{ accountId: A, delta: "100" }]);
    expect(balanceDeltas(src({}))).toEqual([{ accountId: A, delta: "-100" }]);
    expect(balanceDeltas(src({ isReversal: true }))).toEqual([{ accountId: A, delta: "100" }]);
  });

  it("AC-16.6 / D-094 a transfer moves money between accounts, credited in the target's currency", () => {
    expect(balanceDeltas(src({ type: "transfer", toAccountId: B, toAccountAmount: "91.5" }))).toEqual([
      { accountId: A, delta: "-100" },
      { accountId: B, delta: "91.5" },
    ]);
  });

  it("AC-18.5 pending transactions don't move balances", () => {
    expect(balanceDeltas(src({ status: "pending" }))).toEqual([]);
  });

  it("an edit merges undo and redo per account and drops zeros", () => {
    const before = balanceDeltas(src({}));
    const after = balanceDeltas(src({ accountAmount: "250" }));
    expect(mergeDeltas([...invertDeltas(before), ...after])).toEqual([{ accountId: A, delta: "-150" }]);
    expect(mergeDeltas([...invertDeltas(before), ...before])).toEqual([]);
  });
});

describe("lists and labels (AC-16.7, AC-18.2)", () => {
  it("parses the tab, defaulting to all", () => {
    expect(parseTab("review")).toBe("review");
    expect(parseTab(["review"])).toBe("review");
    expect(parseTab("pending")).toBe("all"); // D-140: old links still open the list
    expect(parseTab("nope")).toBe("all");
    expect(parseTab(undefined)).toBe("all");
  });

  it("names a row by description, counterparty, transfer target, then type", () => {
    const view = { description: "", counterparty: null, type: "expense" as const, toAccount: null };
    expect(transactionTitle({ ...view, description: "Lunch" })).toBe("Lunch");
    expect(
      transactionTitle({ ...view, counterparty: { id: P, name: "Grocer", domain: null } } as never),
    ).toBe("Grocer");
    expect(
      transactionTitle({ ...view, type: "transfer", toAccount: { id: B, name: "Savings" } } as never),
    ).toBe("Transfer to Savings");
    expect(transactionTitle(view)).toBe("Expense");
  });

  it("AC-16.7 / AC-18.2 labels Needs review, Unallocated and the stored status", () => {
    expect(statusLabel({ status: "confirmed", needsReview: true, type: "expense" })).toBe("Needs review");
    expect(statusLabel({ status: "confirmed", needsReview: false, type: "expense" })).toBe("Unallocated");
    expect(statusLabel({ status: "confirmed", needsReview: false, type: "transfer" })).toBe("Confirmed");
    expect(statusLabel({ status: "allocated", needsReview: false, type: "income" })).toBe("Allocated");
    expect(statusLabel({ status: "pending", needsReview: false, type: "income" })).toBe("Pending");
  });
});

describe("F-18 allocation rule (AC-18.1, AC-18.2, D-095)", () => {
  const buckets = [
    { id: "b-jan", periodStart: "2027-01-01", periodEnd: "2027-01-31" },
    { id: "b-feb", periodStart: "2027-02-01", periodEnd: "2027-02-28" },
  ];
  const rent: CandidateItem = {
    id: "rent",
    name: "Rent",
    kind: "expense",
    payorId: null,
    providerId: P,
    buckets,
  };
  const salary: CandidateItem = {
    id: "pay",
    name: "Salary",
    kind: "income",
    payorId: P,
    providerId: null,
    buckets,
  };
  const expense: RuleInput = { type: "expense", date: "2027-02-10", payorId: null, providerId: P };

  it("AC-18.1 one linked item → the bucket covering the date", () => {
    expect(applyRule(expense, [rent, salary])).toEqual({
      kind: "allocate",
      itemId: "rent",
      itemName: "Rent",
      bucketId: "b-feb",
    });
    expect(
      applyRule({ type: "income", date: "2027-01-03", payorId: P, providerId: null }, [rent, salary]),
    ).toMatchObject({
      bucketId: "b-jan",
    });
  });

  it("AC-18.2 none, several, or no bucket on the date → Needs review", () => {
    expect(applyRule({ ...expense, providerId: B }, [rent])).toEqual({ kind: "review", reason: "no_item" });
    expect(applyRule(expense, [rent, { ...rent, id: "rent2" }])).toEqual({
      kind: "review",
      reason: "many_items",
    });
    expect(applyRule({ ...expense, date: "2027-03-01" }, [rent])).toEqual({
      kind: "review",
      reason: "no_bucket",
    });
  });

  it("AC-16.7 / rule 8 no covering budget, or a transfer → nothing to allocate", () => {
    expect(applyRule(expense, null)).toEqual({ kind: "none" });
    expect(applyRule({ ...expense, type: "transfer" }, [rent])).toEqual({ kind: "none" });
    expect(linkedItems({ ...expense, providerId: null }, [rent])).toEqual([]);
  });

  it("D-095 manual allocation needs a matching kind and a bucket on the date", () => {
    expect(manualTarget(expense, rent)).toEqual({ bucketId: "b-feb" });
    expect(manualTarget(expense, salary)).toEqual({ error: "kind" });
    expect(manualTarget({ ...expense, type: "transfer" }, rent)).toEqual({ error: "kind" });
    expect(manualTarget({ ...expense, date: "2026-12-31" }, rent)).toEqual({ error: "no_bucket" });
  });
});

describe("FX (AC-16.5, D-027, D-094)", () => {
  it("multiplies exactly and rounds half away from zero", () => {
    expect(multiplyAmount("100", "1.1", 2)).toBe("110");
    expect(multiplyAmount("10.005", "1", 2)).toBe("10.01");
    expect(multiplyAmount("-10.005", "1", 2)).toBe("-10.01");
    expect(multiplyAmount("0.1", "0.2", 4)).toBe("0.02");
    expect(multiplyAmount("12.34", "0.0065", 2)).toBe("0.08");
  });

  it("rounds to the target currency's minor unit", () => {
    expect(convert("10", "1.119", "USD")).toBe("11.19");
    expect(convert("10", "153.456", "JPY")).toBe("1535");
  });

  it("uses the date's rate, else the latest within 7 days (approximate), else none", () => {
    const rates = [
      { date: "2027-03-01", rate: "1.08" },
      { date: "2027-03-05", rate: "1.1" },
      { date: "2027-03-08", rate: "1.2" },
    ];
    expect(pickRate(rates, "2027-03-05")).toEqual({
      rate: "1.1",
      rateDate: "2027-03-05",
      approximate: false,
    });
    expect(pickRate(rates, "2027-03-07")).toEqual({ rate: "1.1", rateDate: "2027-03-05", approximate: true });
    expect(pickRate(rates, "2027-03-20")).toBeNull();
    expect(pickRate([], "2027-03-05")).toBeNull();
  });
});

describe("F-21 dashboard (AC-21.1, AC-21.2)", () => {
  const bucket = (id: string, expectedDate: string, expected: string, real: string): BucketView => ({
    id,
    periodStart: expectedDate,
    periodEnd: expectedDate,
    expectedAmount: expected,
    expectedDate,
    realAmount: real,
    realDate: null,
  });
  const item = (id: string, buckets: BucketView[]): ItemView =>
    ({ id, name: id, buckets }) as unknown as ItemView;
  const category = (name: string, kind: "income" | "expense", items: ItemView[]): CategoryView =>
    ({ id: name, name, kind, needsWantsSavings: null, items }) as CategoryView;
  const budget = (categories: CategoryView[], extra: Partial<BudgetDetail> = {}): BudgetDetail =>
    ({ savingsTarget: "500", minIncome: null, maxExpense: null, categories, ...extra }) as BudgetDetail;

  it("AC-21.2 plans to date, actuals, goal savings and limits", () => {
    const figures = dashboardFigures(
      budget(
        [
          category("Pay", "income", [
            item("Salary", [
              bucket("s1", "2027-01-01", "3000", "3000"),
              bucket("s2", "2027-02-01", "3000", "0"),
            ]),
          ]),
          category("Home", "expense", [
            item("Rent", [
              bucket("r1", "2027-01-05", "1000", "1200"),
              bucket("r2", "2027-02-05", "1000", "0"),
            ]),
          ]),
        ],
        { minIncome: "2500", maxExpense: "1500" },
      ),
      "2027-01-20",
    );
    expect(figures.income).toEqual({ planned: "3000", actual: "3000" });
    expect(figures.expense).toEqual({ planned: "1000", actual: "1200" });
    expect(figures.goal).toEqual({ saved: "1800", target: "500" });
    expect(figures.minIncome).toEqual({ limit: "2500", actual: "3000" });
    expect(figures.maxExpense).toEqual({ limit: "1500", actual: "1200" });
    expect(figures.overBudget).toEqual([
      { itemId: "Rent", name: "Rent", category: "Home", planned: "1000", actual: "1200", over: "200" },
    ]);
  });

  // D-155: a category's monthly line is due on the last day, but rent paid on the 1st isn't over budget.
  it.each(["2026-10-02", "2026-12-23", "2026-12-31", "2027-01-01", "2027-04-10"])(
    "AC-21.1 plans every month begun, as the Budget vs actual report does (%s)",
    (today) => {
      const period = { startDate: "2026-10-01", endDate: "2027-03-31" };
      const line = (id: string, amount: string): ItemView =>
        item(
          id,
          generateBuckets({ ...period, frequency: "monthly", amount, dayOfMonth: LINE_DAY }).map((b, i) => ({
            ...b,
            id: `${id}${i}`,
            realAmount: b.periodStart <= today ? amount : "0",
            realDate: null,
          })),
        );
      const plan = budget(
        [
          category("Pay", "income", [line("Salary", "4650")]),
          category("Housing", "expense", [line("Rent", "1450")]),
        ],
        period,
      );
      const figures = dashboardFigures(plan, today);
      const report = budgetVsActual({ budget: plan, range: reportRange(period, today, {}) }).totals;
      expect(figures.income).toEqual({ planned: report.income.expected, actual: report.income.real });
      expect(figures.expense).toEqual({ planned: report.expense.expected, actual: report.expense.real });
      expect(figures.overBudget).toEqual([]);
    },
  );

  it("AC-21.1 still lists an item that spent more than the months begun planned", () => {
    const rent = item("Rent", [
      { ...bucket("r1", "2027-01-31", "1000", "1200"), periodStart: "2027-01-01" },
      { ...bucket("r2", "2027-02-28", "1000", "0"), periodStart: "2027-02-01" },
    ]);
    const plan = budget([category("Home", "expense", [rent])]);
    expect(dashboardFigures(plan, "2027-01-10").overBudget[0]).toMatchObject({
      planned: "1000",
      over: "200",
    });
  });

  it("AC-21.2 lists at most five over-budget items, the largest first", () => {
    const items = Array.from({ length: 7 }, (_, i) =>
      item(`i${i}`, [bucket(`b${i}`, "2027-01-01", "10", String(11 + i))]),
    );
    const figures = dashboardFigures(budget([category("All", "expense", items)]), "2027-01-31");
    expect(figures.overBudget).toHaveLength(OVER_BUDGET_LIMIT);
    expect(figures.overBudget[0]!.name).toBe("i6");
    expect(figures.minIncome).toBeNull();
  });

  it("AC-21.1 shows the current budget, else the next, else the latest ended; never a draft", () => {
    const b = (id: string, startDate: string, endDate: string, status = "active") => ({
      id,
      status,
      startDate,
      endDate,
    });
    const past = b("past", "2026-01-01", "2026-06-30", "closed");
    const older = b("older", "2025-01-01", "2025-12-31", "closed");
    const next = b("next", "2027-01-01", "2027-12-31");
    const later = b("later", "2028-01-01", "2028-12-31");
    const draft = b("draft", "2026-12-01", "2026-12-31", "draft");
    expect(dashboardBudget([past, next, draft], "2026-12-17")?.id).toBe("next");
    expect(dashboardBudget([later, next], "2026-12-17")?.id).toBe("next");
    expect(dashboardBudget([older, past], "2026-12-17")?.id).toBe("past");
    expect(dashboardBudget([past, next], "2026-03-01")?.id).toBe("past");
    expect(dashboardBudget([draft], "2026-12-17")).toBeNull();
  });
});

describe("F-17 receipts (AC-17.1, AC-17.2, AC-17.3, D-096)", () => {
  it("accepts JPG, PNG, WebP and HEIC up to 10 MB, even when the browser leaves HEIC untyped", () => {
    expect(receiptType("image/jpg", "a.jpg")).toBe("image/jpeg");
    expect(receiptType("", "IMG_1.HEIC")).toBe("image/heic");
    expect(receiptType("application/octet-stream", "a.jpeg")).toBe("image/jpeg");
    expect(receiptType("", "a.png")).toBe("image/png");
    expect(receiptType("", "a.gif")).toBeNull();
    expect(receiptType("application/pdf", "a.pdf")).toBeNull();
    expect(validateReceipt("image/png", "a.png", 1000)).toBeNull();
    expect(validateReceipt("image/png", "a.png", RECEIPT_MAX_BYTES + 1)).toBe(RECEIPT_FILE_MESSAGE);
    expect(validateReceipt("image/png", "a.png", 0)).toBe(RECEIPT_FILE_MESSAGE);
    expect(validateReceipt("text/plain", "a.txt", 10)).toBe(RECEIPT_FILE_MESSAGE);
  });

  it("AC-17.1 keeps well-formed fields and drops wrong ones rather than pre-filling them", () => {
    expect(
      cleanReceiptFields({ date: "2027-03-14", total: "1,234.50", currency: "eur", merchant: "  Bakery " }),
    ).toEqual({
      date: "2027-03-14",
      total: "1234.50",
      currency: "EUR",
      merchant: "Bakery",
    });
    expect(cleanReceiptFields({ date: "14/03/2027", total: "-3", currency: "$", merchant: "" })).toEqual({
      date: null,
      total: null,
      currency: null,
      merchant: null,
    });
    expect(cleanReceiptFields({ total: 15.37 }).total).toBe("15.37");
  });

  it("AC-17.3 a receipt with neither total nor merchant is unreadable", () => {
    expect(isReadable({ date: "2027-01-01", total: null, currency: "USD", merchant: null })).toBe(false);
    expect(isReadable({ date: null, total: "3", currency: null, merchant: null })).toBe(true);
  });

  it("AC-17.2 matches the merchant to one provider, exactly or by a single partial match", () => {
    const providers = [
      { id: "1", name: "Corner Bakery" },
      { id: "2", name: "Whole Foods Market" },
      { id: "3", name: "Shell" },
      { id: "4", name: "Shell Oil" },
    ];
    expect(normalizeMerchant("Café Olé, Inc. #123")).toBe("cafe ole");
    expect(matchProvider("CORNER BAKERY CAFE", providers)?.id).toBe("1");
    expect(matchProvider("Whole Foods", providers)?.id).toBe("2");
    expect(matchProvider("shell", providers)?.id).toBe("3");
    expect(matchProvider("Shell Station", providers)?.id).toBe("3");
    expect(matchProvider("Shell Oil Station", providers)).toBeNull();
    expect(matchProvider("Target", providers)).toBeNull();
    expect(matchProvider("!!!", providers)).toBeNull();
    expect(
      matchProvider("Twin", [
        { id: "a", name: "Twin" },
        { id: "b", name: "twin" },
      ]),
    ).toBeNull();
  });

  it("D-096 only reads back plain files in the user's own receipts folder", () => {
    const prefix = receiptPrefix("dev", A);
    expect(prefix).toBe(`dev/users/${A}/receipts/`);
    expect(isOwnReceiptPath(`${prefix}${B}.jpg`, prefix)).toBe(true);
    expect(isOwnReceiptPath(`${prefix}../avatar.jpg`, prefix)).toBe(false);
    expect(isOwnReceiptPath(`${prefix}${B}.exe`, prefix)).toBe(false);
    expect(isOwnReceiptPath(`dev/users/${B}/receipts/${A}.jpg`, prefix)).toBe(false);
    expect(mediaTypeOfPath("x.png")).toBe("image/png");
    expect(mediaTypeOfPath("x.webp")).toBe("image/webp");
    expect(mediaTypeOfPath("x.heic")).toBe("image/heic");
    expect(mediaTypeOfPath("x.jpg")).toBe("image/jpeg");
  });
});
