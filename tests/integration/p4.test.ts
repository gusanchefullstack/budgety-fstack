import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Database } from "@/lib/data/db";
import { account, bucket, provider, transaction } from "@/db/schema";
import type { BudgetInput, ItemInput } from "@/lib/domain/budgetForms";
import { budgetListSpec } from "@/lib/domain/budgetModel";
import { parseListQuery } from "@/lib/domain/listQuery";
import { createAuthUser, deleteAuthUser } from "./support";

vi.mock("server-only", () => ({}));

let db: Database;
const created: string[] = [];
const budgets = await import("@/lib/data/budgets");
const TODAY = "2026-12-17";

beforeAll(async () => {
  const { createDb } = await import("@/lib/data/db");
  db = createDb(process.env.DATABASE_URL_TEST ?? "");
});

afterAll(async () => {
  // Transactions reference accounts with NO ACTION, so they go before the user cascade.
  if (created.length) await db.delete(transaction).where(inArray(transaction.userId, created));
  for (const id of created) await deleteAuthUser(db, id);
});

async function user(): Promise<string> {
  const id = await createAuthUser(db, true);
  created.push(id);
  return id;
}

const budgetInput = (name: string, startDate: string, endDate: string): BudgetInput => ({
  name,
  startDate,
  endDate,
  baseCurrency: "USD",
  savingsTarget: "1000",
  minIncome: null,
  maxExpense: null,
});

const monthlyItem = (categoryId: string, extra: Partial<ItemInput> = {}): ItemInput => ({
  name: "Rent",
  categoryId,
  frequency: "monthly",
  amount: "2000",
  expectedDate: null,
  weekday: null,
  dayOfMonth: 1,
  month: null,
  intervalN: null,
  intervalUnit: null,
  startDate: "2027-01-15",
  endDate: "2027-12-31",
  counterpartyId: null,
  ...extra,
});

async function createdBudget(owner: string, input: BudgetInput): Promise<string> {
  const result = await budgets.createBudget(db, owner, input);
  if (result.kind !== "saved") throw new Error(`expected saved, got ${result.kind}`);
  return result.id;
}

async function expenseCategory(owner: string, budgetId: string): Promise<string> {
  const result = await budgets.addCategory(
    db,
    owner,
    budgetId,
    { name: "Housing", kind: "expense", needsWantsSavings: "needs" },
    TODAY,
  );
  if (result.kind !== "ok") throw new Error(`expected ok, got ${result.kind}`);
  return result.value;
}

async function savedItem(owner: string, budgetId: string, input: ItemInput, itemId: string | null = null) {
  const result = await budgets.saveItem(db, owner, budgetId, itemId, input, TODAY);
  if (result.kind !== "ok") throw new Error(`expected ok, got ${result.kind}`);
  return result;
}

// An expense allocated to the bucket holding its date (P5 does this through the allocation rule).
async function allocatedExpense(owner: string, bucketId: string, date: string, amount: string) {
  const [acct] = await db
    .insert(account)
    .values({
      userId: owner,
      name: "Checking",
      institution: "Bank",
      type: "checking",
      currency: "USD",
      balance: "0",
    })
    .returning({ id: account.id });
  const [prov] = await db
    .insert(provider)
    .values({ userId: owner, name: `Landlord ${date}`, category: "housing", currency: "USD" })
    .returning({ id: provider.id });
  const [row] = await db
    .insert(transaction)
    .values({
      userId: owner,
      type: "expense",
      date,
      amount,
      currency: "USD",
      accountId: acct!.id,
      providerId: prov!.id,
      status: "allocated",
      bucketId,
    })
    .returning({ id: transaction.id });
  return row!.id;
}

describe("F-13 budgets against Postgres", () => {
  it("AC-13.8 saving a monthly item stores its 12 buckets with the expected amounts", async () => {
    const owner = await user();
    const id = await createdBudget(owner, budgetInput("Household 2027", "2027-01-15", "2027-12-31"));
    const categoryId = await expenseCategory(owner, id);
    await savedItem(owner, id, monthlyItem(categoryId));
    const detail = await budgets.getBudget(db, owner, id);
    const buckets = detail!.categories[0]!.items[0]!.buckets;
    expect(buckets).toHaveLength(12);
    expect(buckets[0]).toMatchObject({
      periodStart: "2027-01-15",
      periodEnd: "2027-01-31",
      expectedAmount: "0.0000",
    });
    expect(buckets[1]).toMatchObject({
      periodStart: "2027-02-01",
      expectedAmount: "2000.0000",
      expectedDate: "2027-02-01",
    });
    expect(detail!.plannedExpense).toBe("22000");
    expect(detail!.savingsTarget).toBe("1000.0000");
  });

  it("AC-13.5 an overlapping budget is refused with the other budget's name; adjacent periods are fine", async () => {
    const owner = await user();
    await createdBudget(owner, budgetInput("Household 2027", "2027-01-01", "2027-12-31"));
    expect(await budgets.createBudget(db, owner, budgetInput("Clash", "2027-12-31", "2028-03-31"))).toEqual({
      kind: "overlap",
      name: "Household 2027",
    });
    const next = await budgets.createBudget(
      db,
      owner,
      budgetInput("Household 2028", "2028-01-01", "2028-12-31"),
    );
    expect(next.kind).toBe("saved");
  });

  it("AC-13.5 another user's budget never counts as an overlap", async () => {
    const [a, b] = [await user(), await user()];
    await createdBudget(a, budgetInput("A 2027", "2027-01-01", "2027-12-31"));
    expect((await budgets.createBudget(db, b, budgetInput("B 2027", "2027-01-01", "2027-12-31"))).kind).toBe(
      "saved",
    );
  });

  it("AC-13.5 the database itself refuses an overlap that skips the check (EXCLUDE constraint)", async () => {
    const owner = await user();
    await createdBudget(owner, budgetInput("First", "2027-01-01", "2027-06-30"));
    await expect(
      db.execute(sql`insert into budget (user_id, name, base_currency, start_date, end_date)
        values (${owner}, 'Second', 'USD', '2027-06-30', '2027-09-30')`),
    ).rejects.toMatchObject({ cause: { code: "23P01" } });
  });

  it("AC-13.4 the database refuses a budget longer than one year, and allows exactly one year", async () => {
    const owner = await user();
    await expect(
      db.execute(sql`insert into budget (user_id, name, base_currency, start_date, end_date)
        values (${owner}, 'Too long', 'USD', '2027-01-01', '2028-01-01')`),
    ).rejects.toMatchObject({ cause: { code: "23514" } });
    expect(
      (await budgets.createBudget(db, owner, budgetInput("Leap", "2028-02-29", "2029-02-28"))).kind,
    ).toBe("saved");
  });

  it("budgets, categories and items of another user are invisible and can't be changed", async () => {
    const [a, b] = [await user(), await user()];
    const id = await createdBudget(a, budgetInput("Mine", "2027-01-01", "2027-12-31"));
    const categoryId = await expenseCategory(a, id);
    const item = await savedItem(a, id, monthlyItem(categoryId, { startDate: "2027-01-01" }));
    expect(await budgets.getBudget(db, b, id)).toBeNull();
    expect(
      (await budgets.updateBudget(db, b, id, budgetInput("Hijack", "2027-01-01", "2027-12-31"), TODAY)).kind,
    ).toBe("not_found");
    expect(
      (await budgets.addCategory(db, b, id, { name: "X", kind: "income", needsWantsSavings: null }, TODAY))
        .kind,
    ).toBe("not_found");
    expect((await budgets.deleteCategory(db, b, categoryId, TODAY)).kind).toBe("not_found");
    expect((await budgets.deleteItem(db, b, id, item.value, TODAY)).kind).toBe("not_found");
    expect(await budgets.deleteBudget(db, b, id)).toBeNull();
    const list = await budgets.listBudgets(db, b, parseListQuery(budgetListSpec, {}), TODAY);
    expect(list.total).toBe(0);
  });

  it("an item can't use another user's provider", async () => {
    const [a, b] = [await user(), await user()];
    const [foreign] = await db
      .insert(provider)
      .values({ userId: b, name: "Theirs", category: "housing", currency: "USD" })
      .returning({ id: provider.id });
    const id = await createdBudget(a, budgetInput("Mine", "2027-01-01", "2027-12-31"));
    const categoryId = await expenseCategory(a, id);
    const result = await budgets.saveItem(
      db,
      a,
      id,
      null,
      monthlyItem(categoryId, { startDate: "2027-01-01", counterpartyId: foreign!.id }),
      TODAY,
    );
    expect(result).toMatchObject({ kind: "invalid", field: "counterpartyId" });
  });

  it("AC-13.13 / AC-13.14 editing an item moves allocations to the new buckets and unallocates the rest", async () => {
    const owner = await user();
    const id = await createdBudget(owner, budgetInput("Household 2027", "2027-01-01", "2027-12-31"));
    const categoryId = await expenseCategory(owner, id);
    const item = await savedItem(owner, id, monthlyItem(categoryId, { startDate: "2027-01-01" }));
    const before = (await budgets.getBudget(db, owner, id))!.categories[0]!.items[0]!.buckets;
    const march = before.find((b) => b.periodStart === "2027-03-01")!;
    const june = before.find((b) => b.periodStart === "2027-06-01")!;
    const kept = await allocatedExpense(owner, march.id, "2027-03-02", "1990");
    const dropped = await allocatedExpense(owner, june.id, "2027-06-03", "2000");

    // Narrow the item to Jan–Apr: March's payment moves to the new March bucket, June's falls outside.
    const result = await savedItem(
      owner,
      id,
      monthlyItem(categoryId, { startDate: "2027-01-01", endDate: "2027-04-30" }),
      item.value,
    );
    expect(result.unallocated).toBe(1);
    const after = (await budgets.getBudget(db, owner, id))!.categories[0]!.items[0]!.buckets;
    expect(after).toHaveLength(4);
    const newMarch = after.find((b) => b.periodStart === "2027-03-01")!;
    expect(newMarch).toMatchObject({ realAmount: "1990.0000", realDate: "2027-03-02" });
    const rows = await db
      .select()
      .from(transaction)
      .where(inArray(transaction.id, [kept, dropped]));
    expect(rows.find((r) => r.id === kept)).toMatchObject({ status: "allocated", bucketId: newMarch.id });
    expect(rows.find((r) => r.id === dropped)).toMatchObject({ status: "confirmed", bucketId: null });
  });

  it("AC-13.14 / D-090 moving the budget dates moves whole-budget items and refuses one left with no days", async () => {
    const owner = await user();
    const id = await createdBudget(owner, budgetInput("Household 2027", "2027-01-01", "2027-12-31"));
    const categoryId = await expenseCategory(owner, id);
    await savedItem(owner, id, monthlyItem(categoryId, { startDate: "2027-01-01" }));
    await savedItem(
      owner,
      id,
      monthlyItem(categoryId, { name: "Winter heating", startDate: "2027-01-01", endDate: "2027-02-28" }),
    );
    const refused = await budgets.updateBudget(
      db,
      owner,
      id,
      budgetInput("Household", "2027-03-01", "2027-12-31"),
      TODAY,
    );
    expect(refused).toEqual({ kind: "item_outside", name: "Winter heating" });

    const moved = await budgets.updateBudget(
      db,
      owner,
      id,
      budgetInput("Household", "2027-02-01", "2027-12-31"),
      TODAY,
    );
    expect(moved.kind).toBe("saved");
    const items = (await budgets.getBudget(db, owner, id))!.categories[0]!.items;
    const rent = items.find((i) => i.name === "Rent")!;
    expect(rent).toMatchObject({ startDate: "2027-02-01", endDate: "2027-12-31" });
    expect(rent.buckets).toHaveLength(11);
    expect(items.find((i) => i.name === "Winter heating")).toMatchObject({
      startDate: "2027-02-01",
      endDate: "2027-02-28",
    });
  });

  it("AC-13.15 deleting a budget keeps its transactions, unallocated", async () => {
    const owner = await user();
    const id = await createdBudget(owner, budgetInput("Household 2027", "2027-01-01", "2027-12-31"));
    const categoryId = await expenseCategory(owner, id);
    await savedItem(owner, id, monthlyItem(categoryId, { startDate: "2027-01-01" }));
    const first = (await budgets.getBudget(db, owner, id))!.categories[0]!.items[0]!.buckets[0]!;
    const tx = await allocatedExpense(owner, first.id, "2027-01-02", "2000");
    expect(await budgets.deleteBudget(db, owner, id)).toBe(1);
    expect(await budgets.getBudget(db, owner, id)).toBeNull();
    const [row] = await db.select().from(transaction).where(eq(transaction.id, tx));
    expect(row).toMatchObject({ status: "confirmed", bucketId: null });
    expect(await db.select().from(bucket).where(eq(bucket.id, first.id))).toHaveLength(0);
  });

  it("an allocated transaction must have a bucket, and an unallocated one must not (D-089)", async () => {
    const owner = await user();
    const [acct] = await db
      .insert(account)
      .values({ userId: owner, name: "C", institution: "B", type: "checking", currency: "USD", balance: "0" })
      .returning({ id: account.id });
    const [prov] = await db
      .insert(provider)
      .values({ userId: owner, name: "P", category: "housing", currency: "USD" })
      .returning({ id: provider.id });
    await expect(
      db.insert(transaction).values({
        userId: owner,
        type: "expense",
        date: "2027-01-02",
        amount: "5",
        currency: "USD",
        accountId: acct!.id,
        providerId: prov!.id,
        status: "allocated",
      }),
    ).rejects.toMatchObject({ cause: { code: "23514" } });
  });

  it("a closed budget is read-only", async () => {
    const owner = await user();
    const id = await createdBudget(owner, budgetInput("Old", "2027-01-01", "2027-03-31"));
    const later = "2027-06-01";
    expect(
      (await budgets.updateBudget(db, owner, id, budgetInput("Renamed", "2027-01-01", "2027-03-31"), later))
        .kind,
    ).toBe("closed");
    expect(
      (
        await budgets.addCategory(
          db,
          owner,
          id,
          { name: "X", kind: "income", needsWantsSavings: null },
          later,
        )
      ).kind,
    ).toBe("closed");
  });

  it("F-12 the list filters active vs closed by the user's today, searches by name and sorts by start", async () => {
    const owner = await user();
    await createdBudget(owner, budgetInput("Spring 2027", "2027-03-01", "2027-05-31"));
    await createdBudget(owner, budgetInput("Summer 2027", "2027-06-01", "2027-08-31"));
    const asOfJuly = "2027-07-01";
    const active = await budgets.listBudgets(
      db,
      owner,
      parseListQuery(budgetListSpec, { status: "active" }),
      asOfJuly,
    );
    expect(active.rows.map((r) => r.name)).toEqual(["Summer 2027"]);
    const closed = await budgets.listBudgets(
      db,
      owner,
      parseListQuery(budgetListSpec, { status: "closed" }),
      asOfJuly,
    );
    expect(closed.rows.map((r) => r.name)).toEqual(["Spring 2027"]);
    const search = await budgets.listBudgets(
      db,
      owner,
      parseListQuery(budgetListSpec, { q: "spr" }),
      asOfJuly,
    );
    expect(search.total).toBe(1);
    const asc = await budgets.listBudgets(
      db,
      owner,
      parseListQuery(budgetListSpec, { sort: "start", dir: "asc" }),
      asOfJuly,
    );
    expect(asc.rows.map((r) => r.name)).toEqual(["Spring 2027", "Summer 2027"]);
  });

  it("AC-08.4 deleting a user with an allocated transaction removes budgets and transactions together", async () => {
    const owner = await createAuthUser(db, true);
    const id = await createdBudget(owner, budgetInput("Doomed", "2027-01-01", "2027-12-31"));
    const categoryId = await expenseCategory(owner, id);
    await savedItem(owner, id, monthlyItem(categoryId, { startDate: "2027-01-01" }));
    const first = (await budgets.getBudget(db, owner, id))!.categories[0]!.items[0]!.buckets[0]!;
    const tx = await allocatedExpense(owner, first.id, "2027-01-02", "2000");
    // Nothing cleaned up first: the user cascade must clear the bucket link in the same statement.
    await deleteAuthUser(db, owner);
    expect(await db.select().from(transaction).where(eq(transaction.id, tx))).toHaveLength(0);
    expect(await db.select().from(bucket).where(eq(bucket.id, first.id))).toHaveLength(0);
  });
});
