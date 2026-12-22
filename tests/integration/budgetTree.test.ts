import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Database } from "@/lib/data/db";
import { account, bucket, budgetItem, category, payor, provider, transaction } from "@/db/schema";
import type { BudgetInput, ItemInput } from "@/lib/domain/budgetForms";
import type { TransactionInput } from "@/lib/domain/transactions";
import { STARTER_CATEGORIES } from "@/lib/domain/budgetTree";
import { createAuthUser, deleteAuthUser } from "./support";

vi.mock("server-only", () => ({}));

// PL-02 / PL-03 (D-148 – D-150): the tree-style budget, its category lines and the saved transactions.
let db: Database;
const created: string[] = [];
const budgets = await import("@/lib/data/budgets");
const txs = await import("@/lib/data/transactions");
const TODAY = "2026-12-17";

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

async function setup(owner: string) {
  const [acct] = await db
    .insert(account)
    .values({
      userId: owner,
      name: "Main",
      institution: "Bank",
      type: "checking",
      currency: "USD",
      balance: "5000",
    })
    .returning({ id: account.id });
  const [power] = await db
    .insert(provider)
    .values({ userId: owner, name: "City Power", category: "utilities", currency: "USD" })
    .returning({ id: provider.id });
  const [water] = await db
    .insert(provider)
    .values({ userId: owner, name: "Water Co", category: "utilities", currency: "USD" })
    .returning({ id: provider.id });
  const [cinema] = await db
    .insert(provider)
    .values({ userId: owner, name: "Cinema", category: "entertainment", currency: "USD" })
    .returning({ id: provider.id });
  const [acme] = await db
    .insert(payor)
    .values({ userId: owner, name: "Acme", category: "employer", currency: "USD" })
    .returning({ id: payor.id });
  return { acct: acct!.id, power: power!.id, water: water!.id, cinema: cinema!.id, acme: acme!.id };
}

const budgetInput = (start = "2027-01-01", end = "2027-12-31"): BudgetInput => ({
  name: `Plan ${start}`,
  startDate: start,
  endDate: end,
  baseCurrency: "USD",
  savingsTarget: "1200",
  minIncome: null,
  maxExpense: null,
});

const spend = (accountId: string, extra: Partial<TransactionInput>): TransactionInput => ({
  type: "expense",
  date: "2027-03-05",
  amount: "80",
  currency: "USD",
  description: "",
  accountId,
  toAccountId: null,
  payorId: null,
  providerId: null,
  ...extra,
});

async function saved(owner: string, input: TransactionInput): Promise<string> {
  const result = await txs.saveTransaction(db, owner, null, input);
  if (result.kind !== "ok") throw new Error(result.kind);
  return result.id;
}

async function lineOf(categoryId: string) {
  const [line] = await db
    .select()
    .from(budgetItem)
    .where(and(eq(budgetItem.categoryId, categoryId), eq(budgetItem.isCategoryLine, true)));
  return line ?? null;
}

async function categoryNamed(budgetId: string, name: string): Promise<string> {
  const [c] = await db
    .select({ id: category.id })
    .from(category)
    .where(and(eq(category.budgetId, budgetId), eq(category.name, name)));
  return c!.id;
}

async function balance(id: string): Promise<string> {
  const [a] = await db.select({ b: account.balance }).from(account).where(eq(account.id, id));
  return a!.b;
}

const detail = (categoryId: string, providerId: string): ItemInput => ({
  name: "City Power",
  categoryId,
  frequency: "monthly",
  amount: "90",
  expectedDate: null,
  weekday: null,
  dayOfMonth: 5,
  month: null,
  intervalN: null,
  intervalUnit: null,
  startDate: "2027-01-01",
  endDate: "2027-12-31",
  counterpartyId: providerId,
});

describe("AC-13.20 AC-13.21 the category's monthly line (D-148)", () => {
  it("is created with the category, and details take their part of the amount", async () => {
    const owner = await user();
    const { power } = await setup(owner);
    const made = await budgets.createBudget(db, owner, budgetInput(), [], undefined, [
      { kind: "expense", name: "Utilities", monthly: "200" },
    ]);
    if (made.kind !== "saved") throw new Error(made.kind);
    const utilities = await categoryNamed(made.id, "Utilities");
    expect((await lineOf(utilities))?.amount).toBe("200.0000");

    const added = await budgets.saveItem(db, owner, made.id, null, detail(utilities, power), TODAY);
    expect(added.kind).toBe("ok");
    expect((await lineOf(utilities))?.amount).toBe("110.0000");

    // Details over the amount leave the line at 0; it stays, so the category still takes transactions.
    const tree = await budgets.saveTree(
      db,
      owner,
      made.id,
      { amounts: [{ categoryId: utilities, monthly: "50" }], added: [] },
      TODAY,
    );
    expect(tree.kind).toBe("ok");
    expect((await lineOf(utilities))?.amount).toBe("0.0000");

    // The line isn't edited or deleted as a detail.
    const line = (await lineOf(utilities))!;
    expect((await budgets.deleteItem(db, owner, made.id, line.id, TODAY)).kind).toBe("not_found");

    // Clearing the amount makes the category just its details again.
    await budgets.saveTree(
      db,
      owner,
      made.id,
      { amounts: [{ categoryId: utilities, monthly: null }], added: [] },
      TODAY,
    );
    expect(await lineOf(utilities)).toBeNull();
  });

  it("adds a category from the plan and spreads a shorter budget over its months", async () => {
    const owner = await user();
    await setup(owner);
    const made = await budgets.createBudget(db, owner, budgetInput("2027-01-01", "2027-03-31"));
    if (made.kind !== "saved") throw new Error(made.kind);
    const tree = await budgets.saveTree(
      db,
      owner,
      made.id,
      { amounts: [], added: [{ kind: "income", name: "Employer", monthly: "3000" }] },
      TODAY,
    );
    expect(tree.kind).toBe("ok");
    const employer = await categoryNamed(made.id, "Employer");
    const line = (await lineOf(employer))!;
    const buckets = await db.select().from(bucket).where(eq(bucket.itemId, line.id));
    expect(buckets.map((b) => Number(b.expectedAmount))).toEqual([3000, 3000, 3000]);
  });

  it("AC-13.22 Start empty keeps the usual categories in their order", async () => {
    const owner = await user();
    await setup(owner);
    const made = await budgets.createBudget(
      db,
      owner,
      budgetInput("2027-01-01", "2027-12-31"),
      [],
      undefined,
      STARTER_CATEGORIES,
    );
    if (made.kind !== "saved") throw new Error(made.kind);
    const shown = await budgets.getBudget(db, owner, made.id);
    expect(shown!.categories.map((c) => c.name)).toEqual(STARTER_CATEGORIES.map((c) => c.name));
    expect(shown!.categories.every((c) => c.monthlyAmount === null && c.items.length === 0)).toBe(true);
    expect(shown!.categories.find((c) => c.name === "Housing")!.needsWantsSavings).toBe("needs");
    expect(shown!.categories.find((c) => c.name === "Employer")!.needsWantsSavings).toBeNull();
  });
});

describe("AC-18.7 saved transactions go into a new budget (D-150)", () => {
  it("places those dated in the period, by detail or by category, without moving balances again", async () => {
    const owner = await user();
    const { acct, power, water, cinema, acme } = await setup(owner);
    const old = await saved(owner, spend(acct, { date: "2026-11-20", providerId: water }));
    const water1 = await saved(owner, spend(acct, { date: "2027-02-10", providerId: water }));
    const power1 = await saved(owner, spend(acct, { date: "2027-02-05", providerId: power, amount: "90" }));
    const film = await saved(owner, spend(acct, { date: "2027-02-12", providerId: cinema, amount: "15" }));
    const pay = await saved(owner, {
      ...spend(acct, { date: "2027-02-01", amount: "3000" }),
      type: "income",
      payorId: acme,
    });
    const before = await balance(acct);

    const made = await budgets.createBudget(db, owner, budgetInput(), [], undefined, [
      { kind: "income", name: "Employer", monthly: "3000" },
      { kind: "expense", name: "Utilities", monthly: "200" },
    ]);
    if (made.kind !== "saved") throw new Error(made.kind);
    const utilities = await categoryNamed(made.id, "Utilities");
    await budgets.saveItem(db, owner, made.id, null, detail(utilities, power), TODAY);

    expect(await txs.placeSavedTransactions(db, owner, made.id)).toBe(3);
    const rows = await db.select().from(transaction).where(eq(transaction.userId, owner));
    const byId = new Map(rows.map((r) => [r.id, r]));
    const itemOf = async (id: string) => {
      const bucketId = byId.get(id)!.bucketId;
      if (!bucketId) return null;
      const [b] = await db.select({ itemId: bucket.itemId }).from(bucket).where(eq(bucket.id, bucketId));
      const [i] = await db.select().from(budgetItem).where(eq(budgetItem.id, b!.itemId));
      return i!;
    };
    expect((await itemOf(power1))?.name).toBe("City Power");
    expect((await itemOf(water1))?.isCategoryLine).toBe(true);
    expect((await itemOf(pay))?.isCategoryLine).toBe(true);
    // No "Hobbies and leisure" category, and November is before the budget: both stay unplaced.
    expect(byId.get(film)!.status).toBe("confirmed");
    expect(byId.get(old)!.status).toBe("confirmed");
    expect(await balance(acct)).toBe(before);

    // Real amounts follow; a second pass places nothing new.
    const line = (await lineOf(utilities))!;
    const [feb] = await db
      .select()
      .from(bucket)
      .where(and(eq(bucket.itemId, line.id), eq(bucket.periodStart, "2027-02-01")));
    expect(Number(feb!.realAmount)).toBe(80);
    expect(await txs.placeSavedTransactions(db, owner, made.id)).toBe(0);
  });

  it("leaves drafts and other users' budgets alone", async () => {
    const owner = await user();
    const other = await user();
    const { acct, water } = await setup(owner);
    await saved(owner, spend(acct, { date: "2027-02-10", providerId: water }));
    const made = await budgets.createBudget(db, owner, budgetInput(), [], { summary: "s", rationales: {} }, [
      { kind: "expense", name: "Utilities", monthly: "200" },
    ]);
    if (made.kind !== "saved") throw new Error(made.kind);
    expect(await txs.placeSavedTransactions(db, owner, made.id)).toBe(0);
    expect(await txs.placeSavedTransactions(db, other, made.id)).toBe(0);
  });
});
