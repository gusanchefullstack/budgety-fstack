import { renderToBuffer } from "@react-pdf/renderer";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Database } from "@/lib/data/db";
import { account, budget, importJob, payor, provider } from "@/db/schema";
import type { BudgetInput, ItemInput } from "@/lib/domain/budgetForms";
import { buildReport } from "@/lib/domain/reports";
import { reportPdfModel } from "@/lib/domain/reportPdf";
import type { TransactionInput } from "@/lib/domain/transactions";
import { createAuthUser, deleteAuthUser } from "./support";

vi.mock("server-only", () => ({}));

let db: Database;
const created: string[] = [];
const budgets = await import("@/lib/data/budgets");
const txs = await import("@/lib/data/transactions");
const reports = await import("@/lib/data/reports");
const imports = await import("@/lib/data/imports");
const { reportDocument } = await import("@/lib/pdf/ReportDocument");
const TODAY = "2027-03-20";

beforeAll(async () => {
  const { createDb } = await import("@/lib/data/db");
  db = createDb(process.env.DATABASE_URL_TEST ?? "");
});

afterAll(async () => {
  for (const id of created) await deleteAuthUser(db, id);
});

async function user(): Promise<string> {
  const id = await createAuthUser(db, true);
  created.push(id);
  return id;
}

async function newAccount(owner: string, currency = "USD", name = `Acct ${currency}`): Promise<string> {
  const [row] = await db
    .insert(account)
    .values({ userId: owner, name, institution: "Bank", type: "checking", currency, balance: "5000" })
    .returning({ id: account.id });
  return row!.id;
}

async function newProvider(owner: string): Promise<string> {
  const [row] = await db
    .insert(provider)
    .values({ userId: owner, name: "Landlord", category: "housing", currency: "USD" })
    .returning({ id: provider.id });
  return row!.id;
}

async function newPayor(owner: string): Promise<string> {
  const [row] = await db
    .insert(payor)
    .values({ userId: owner, name: "Acme", category: "employer", currency: "USD" })
    .returning({ id: payor.id });
  return row!.id;
}

const budgetInput = (name: string): BudgetInput => ({
  name,
  startDate: "2027-01-01",
  endDate: "2027-12-31",
  baseCurrency: "USD",
  savingsTarget: "1000",
  minIncome: null,
  maxExpense: null,
});

const item = (name: string, categoryId: string, counterpartyId: string, amount: string): ItemInput => ({
  name,
  categoryId,
  frequency: "monthly",
  amount,
  expectedDate: null,
  weekday: null,
  dayOfMonth: 1,
  month: null,
  intervalN: null,
  intervalUnit: null,
  startDate: "2027-01-01",
  endDate: "2027-12-31",
  counterpartyId,
});

// A 2027 budget: Salary 3000/month from Acme, Rent 1000/month to the landlord.
async function household(owner: string, name = "Household") {
  const prov = await newProvider(owner);
  const pay = await newPayor(owner);
  const saved = await budgets.createBudget(db, owner, budgetInput(name));
  if (saved.kind !== "saved") throw new Error(saved.kind);
  const add = async (
    cat: string,
    kind: "income" | "expense",
    itemName: string,
    cp: string,
    amount: string,
  ) => {
    const c = await budgets.addCategory(
      db,
      owner,
      saved.id,
      { name: cat, kind, needsWantsSavings: kind === "expense" ? "needs" : null },
      TODAY,
    );
    if (c.kind !== "ok") throw new Error(c.kind);
    const it = await budgets.saveItem(db, owner, saved.id, null, item(itemName, c.value, cp, amount), TODAY);
    if (it.kind !== "ok") throw new Error(it.kind);
  };
  await add("Salary", "income", "Acme pay", pay, "3000");
  await add("Housing", "expense", "Rent", prov, "1000");
  return { budgetId: saved.id, prov, pay };
}

async function record(
  owner: string,
  input: Partial<TransactionInput> & Pick<TransactionInput, "type" | "accountId">,
) {
  const result = await txs.saveTransaction(db, owner, null, {
    date: "2027-02-01",
    amount: "100",
    currency: "USD",
    description: "",
    toAccountId: null,
    payorId: null,
    providerId: null,
    ...input,
  });
  if (result.kind !== "ok") throw new Error(result.kind);
  return result.id;
}

describe("P7 reports (F-22, AC-21.4)", () => {
  it("AC-22.1 reports read the owner's budget, its allocated rows and every account movement in the range", async () => {
    const owner = await user();
    const usd = await newAccount(owner, "USD", "Checking");
    const eur = await newAccount(owner, "EUR", "Euro card");
    const { budgetId, prov, pay } = await household(owner);
    await record(owner, { type: "income", accountId: usd, payorId: pay, amount: "3000", date: "2027-01-01" });
    await record(owner, { type: "income", accountId: usd, payorId: pay, amount: "3100", date: "2027-02-01" });
    await record(owner, {
      type: "expense",
      accountId: usd,
      providerId: prov,
      amount: "1000",
      date: "2027-01-02",
    });
    // A foreign expense: allocated at its stored base amount (fake FX: 1 EUR = 1.1 USD).
    await record(owner, {
      type: "expense",
      accountId: eur,
      providerId: prov,
      amount: "100",
      currency: "EUR",
      date: "2027-02-03",
    });
    // A transfer and an unallocated expense count in R6 only.
    await record(owner, {
      type: "transfer",
      accountId: usd,
      toAccountId: eur,
      amount: "200",
      date: "2027-02-10",
    });
    // Reversed: neither it nor its reversal counts anywhere.
    const reversed = await record(owner, {
      type: "expense",
      accountId: usd,
      providerId: prov,
      amount: "999",
      date: "2027-02-15",
    });
    expect((await txs.reverseTransaction(db, owner, reversed, TODAY)).kind).toBe("ok");
    // Outside the range.
    await record(owner, { type: "income", accountId: usd, payorId: pay, amount: "3000", date: "2027-03-01" });

    const loaded = await reports.reportInput(db, owner, TODAY, {
      budget: budgetId,
      from: "2027-01-01",
      to: "2027-02-28",
    });
    expect(loaded).not.toBeNull();
    const { input } = loaded!;
    expect(input.range).toEqual({ from: "2027-01-01", to: "2027-02-28" });

    const r3 = buildReport("r3", input);
    expect(r3.kind === "r3" && r3.totals).toEqual({ income: "6100", expense: "1110", net: "4990" });
    const r1 = buildReport("r1", input);
    expect(r1.kind === "r1" && r1.totals.income).toMatchObject({ expected: "6000", real: "6100" });
    expect(r1.kind === "r1" && r1.totals.expense).toMatchObject({ expected: "2000", real: "1110" });
    const r6 = buildReport("r6", input);
    if (r6.kind !== "r6") throw new Error(r6.kind);
    const checking = r6.accounts.find((a) => a.name === "Checking")!;
    const card = r6.accounts.find((a) => a.name === "Euro card")!;
    expect(checking).toMatchObject({ moneyIn: "6100", moneyOut: "1000", transfersOut: "200" });
    // The transfer leg converts the source amount (USD, the base) and the EUR expense keeps its base amount.
    expect(card).toMatchObject({ moneyOut: "110", transfersIn: "200" });
  });

  it("AC-22.1 another user's budget, a draft or none at all gives nothing", async () => {
    const owner = await user();
    const other = await user();
    const { budgetId } = await household(owner);
    expect(await reports.reportInput(db, other, TODAY, { budget: budgetId })).toBeNull();
    expect(await reports.reportInput(db, other, TODAY, {})).toBeNull();
    await db.update(budget).set({ status: "draft" }).where(eq(budget.id, budgetId));
    expect(await reports.reportInput(db, owner, TODAY, { budget: budgetId })).toBeNull();
  });

  it("AC-22.1 the default is the budget covering today, so far; a requested range is clipped to the budget", async () => {
    const owner = await user();
    const { budgetId } = await household(owner);
    const byDefault = await reports.reportInput(db, owner, TODAY, {});
    expect(byDefault?.input.budget.id).toBe(budgetId);
    expect(byDefault?.input.range).toEqual({ from: "2027-01-01", to: TODAY });
    const clipped = await reports.reportInput(db, owner, TODAY, {
      budget: budgetId,
      from: "2026-06-01",
      to: "2028-01-01",
    });
    expect(clipped?.input.range).toEqual({ from: "2027-01-01", to: "2027-12-31" });
  });

  it("AC-22.2 the PDF renders from the same report data, with title, range and generation date", async () => {
    const owner = await user();
    const usd = await newAccount(owner);
    const { budgetId, pay } = await household(owner, "PDF budget");
    await record(owner, { type: "income", accountId: usd, payorId: pay, amount: "3000", date: "2027-01-01" });
    const { input } = (await reports.reportInput(db, owner, TODAY, { budget: budgetId }))!;
    for (const id of ["r1", "r2", "r3", "r4", "r5", "r6", "r7"] as const) {
      const model = reportPdfModel({
        id,
        report: buildReport(id, input),
        budgetName: input.budget.name,
        currency: "USD",
        range: input.range,
        locale: "en-US",
        generatedAt: new Date("2027-03-20T12:00:00Z"),
        timeZone: "UTC",
      });
      expect(model.subtitle).toContain("PDF budget");
      const pdf = await renderToBuffer(reportDocument(model));
      expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
      expect(pdf.length).toBeGreaterThan(1500);
    }
  });

  it("AC-21.1 recent activity lists the owner's finished imports only", async () => {
    const owner = await user();
    const other = await user();
    const counts = {
      transactions: 3,
      duplicates: 0,
      tooOld: 0,
      unreadable: 0,
      partial: false,
      imported: 3,
      skipped: 0,
    };
    await db.insert(importJob).values([
      { userId: owner, source: "statement", fileName: "done.csv", status: "done", counts },
      { userId: owner, source: "statement", fileName: "review.csv", status: "review", counts },
      { userId: other, source: "statement", fileName: "theirs.csv", status: "done", counts },
    ]);
    const recent = await imports.recentImports(db, owner, 10);
    expect(recent.map((r) => [r.fileName, r.imported])).toEqual([["done.csv", 3]]);
  });
});
