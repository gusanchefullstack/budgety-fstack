import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Database } from "@/lib/data/db";
import { account, bucket, payor, provider, transaction } from "@/db/schema";
import type { BudgetInput, ItemInput } from "@/lib/domain/budgetForms";
import { parseListQuery } from "@/lib/domain/listQuery";
import { transactionListSpec, type TransactionInput } from "@/lib/domain/transactions";
import { createAuthUser, deleteAuthUser } from "./support";

vi.mock("server-only", () => ({}));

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

async function newAccount(owner: string, currency = "USD", balance = "1000"): Promise<string> {
  const [row] = await db
    .insert(account)
    .values({
      userId: owner,
      name: `Acct ${currency}`,
      institution: "Bank",
      type: "checking",
      currency,
      balance,
    })
    .returning({ id: account.id });
  return row!.id;
}

async function balanceOf(id: string): Promise<number> {
  const [row] = await db.select({ b: account.balance }).from(account).where(eq(account.id, id));
  return Number(row!.b);
}

async function newProvider(owner: string, name = "Landlord", archived = false): Promise<string> {
  const [row] = await db
    .insert(provider)
    .values({
      userId: owner,
      name,
      category: "housing",
      currency: "USD",
      archivedAt: archived ? new Date() : null,
    })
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

const budgetInput = (start = "2027-01-01", end = "2027-12-31", baseCurrency = "USD"): BudgetInput => ({
  name: `Budget ${start}`,
  startDate: start,
  endDate: end,
  baseCurrency,
  savingsTarget: "1000",
  minIncome: null,
  maxExpense: null,
});

const item = (
  categoryId: string,
  counterpartyId: string | null,
  extra: Partial<ItemInput> = {},
): ItemInput => ({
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
  startDate: "2027-01-01",
  endDate: "2027-12-31",
  counterpartyId,
  ...extra,
});

// A budget with one expense item linked to `providerId` (and optionally an income item linked to a payor).
async function budgetWithItem(
  owner: string,
  providerId: string | null,
  opts: { start?: string; end?: string; currency?: string; today?: string } = {},
): Promise<{ budgetId: string; itemId: string; categoryId: string }> {
  const start = opts.start ?? "2027-01-01";
  const end = opts.end ?? "2027-12-31";
  const saved = await budgets.createBudget(db, owner, budgetInput(start, end, opts.currency));
  if (saved.kind !== "saved") throw new Error(saved.kind);
  const cat = await budgets.addCategory(
    db,
    owner,
    saved.id,
    { name: "Home", kind: "expense", needsWantsSavings: "needs" },
    opts.today ?? TODAY,
  );
  if (cat.kind !== "ok") throw new Error(cat.kind);
  const it = await budgets.saveItem(
    db,
    owner,
    saved.id,
    null,
    item(cat.value, providerId, { startDate: start, endDate: end }),
    opts.today ?? TODAY,
  );
  if (it.kind !== "ok") throw new Error(it.kind);
  return { budgetId: saved.id, itemId: it.value, categoryId: cat.value };
}

const expense = (
  accountId: string,
  providerId: string,
  extra: Partial<TransactionInput> = {},
): TransactionInput => ({
  type: "expense",
  date: "2027-03-05",
  amount: "120",
  currency: "USD",
  description: "",
  accountId,
  toAccountId: null,
  payorId: null,
  providerId,
  ...extra,
});

async function saved(owner: string, input: TransactionInput, id: string | null = null) {
  const result = await txs.saveTransaction(db, owner, id, input);
  if (result.kind !== "ok") throw new Error(`expected ok, got ${result.kind}`);
  return result;
}

async function row(id: string) {
  const [r] = await db.select().from(transaction).where(eq(transaction.id, id));
  return r!;
}

async function realOf(bucketId: string): Promise<string> {
  const [b] = await db.select({ r: bucket.realAmount }).from(bucket).where(eq(bucket.id, bucketId));
  return b!.r;
}

const query = (params: Record<string, string> = {}) => parseListQuery(transactionListSpec, params);

describe("F-16 / F-18 transactions against Postgres", () => {
  it("AC-16.1 / AC-16.7 a manual entry saves as Confirmed; outside every budget it is listed as Unallocated", async () => {
    const owner = await user();
    const acct = await newAccount(owner);
    const prov = await newProvider(owner);
    const result = await saved(owner, expense(acct, prov, { date: "2026-06-01" }));
    expect(result.outcome).toEqual({ kind: "none" });
    expect(await row(result.id)).toMatchObject({
      status: "confirmed",
      source: "manual",
      bucketId: null,
      baseAmount: null,
    });
    const unallocated = await txs.listTransactions(db, owner, query({ allocation: "unallocated" }), "all");
    expect(unallocated.rows.map((r) => r.id)).toEqual([result.id]);
    expect((await txs.countTransactions(db, owner)).review).toBe(0);
  });

  it("AC-18.1 an expense whose provider is linked to exactly one item allocates to the bucket of its date", async () => {
    const owner = await user();
    const acct = await newAccount(owner);
    const prov = await newProvider(owner);
    await budgetWithItem(owner, prov);
    const result = await saved(owner, expense(acct, prov, { amount: "2000" }));
    expect(result.outcome).toEqual({ kind: "allocated", itemName: "Rent" });
    const r = await row(result.id);
    expect(r).toMatchObject({ status: "allocated", fxRate: "1.0000000000", baseAmount: "2000.0000" });
    expect(await realOf(r.bucketId!)).toBe("2000.0000");
    const view = await txs.getTransaction(db, owner, result.id);
    expect(view!.allocation).toMatchObject({
      itemName: "Rent",
      periodStart: "2027-03-01",
      periodEnd: "2027-03-31",
    });
    const inBucket = await txs.listTransactions(db, owner, query({ bucket: r.bucketId! }), "all");
    expect(inBucket.rows.map((x) => x.id)).toEqual([result.id]);
  });

  it("AC-18.2 no linked item, or two linked items, sends it to Needs review", async () => {
    const owner = await user();
    const acct = await newAccount(owner);
    const linked = await newProvider(owner, "Landlord");
    const other = await newProvider(owner, "Grocer");
    const { budgetId, categoryId } = await budgetWithItem(owner, linked);
    const none = await saved(owner, expense(acct, other));
    expect(none.outcome).toEqual({ kind: "review" });
    await budgets.saveItem(db, owner, budgetId, null, item(categoryId, linked, { name: "Rent 2" }), TODAY);
    const two = await saved(owner, expense(acct, linked));
    expect(two.outcome).toEqual({ kind: "review" });
    const review = await txs.listTransactions(db, owner, query(), "review");
    expect(review.rows.map((r) => r.id).sort()).toEqual([none.id, two.id].sort());
    expect(review.rows.every((r) => r.needsReview)).toBe(true);
    expect((await txs.countTransactions(db, owner)).review).toBe(2);
  });

  it("AC-16.3 allocated transactions can't be edited or deleted, by the data layer or directly in SQL", async () => {
    const owner = await user();
    const acct = await newAccount(owner);
    const prov = await newProvider(owner);
    await budgetWithItem(owner, prov);
    const { id } = await saved(owner, expense(acct, prov));
    expect((await txs.saveTransaction(db, owner, id, expense(acct, prov, { amount: "1" }))).kind).toBe(
      "locked",
    );
    expect(await txs.deleteTransaction(db, owner, id)).toBe("locked");
    await expect(db.execute(sql`update "transaction" set amount = 1 where id = ${id}`)).rejects.toThrow();
    await expect(db.execute(sql`delete from "transaction" where id = ${id}`)).rejects.toThrow();
  });

  it("AC-16.3 / AC-16.8 a confirmed transaction can be edited and deleted, and the balance follows", async () => {
    const owner = await user();
    const acct = await newAccount(owner, "USD", "1000");
    const prov = await newProvider(owner);
    const { id } = await saved(owner, expense(acct, prov, { date: "2026-06-01", amount: "100" }));
    expect(await balanceOf(acct)).toBe(900);
    await saved(owner, expense(acct, prov, { date: "2026-06-01", amount: "250" }), id);
    expect(await balanceOf(acct)).toBe(750);
    expect(await txs.deleteTransaction(db, owner, id)).toBe("deleted");
    expect(await balanceOf(acct)).toBe(1000);
  });

  it("AC-16.4 Reverse creates a linked opposite transaction in the same bucket; the pair nets to 0", async () => {
    const owner = await user();
    const acct = await newAccount(owner, "USD", "1000");
    const prov = await newProvider(owner);
    await budgetWithItem(owner, prov);
    const { id } = await saved(owner, expense(acct, prov, { amount: "300" }));
    const original = await row(id);
    expect(await realOf(original.bucketId!)).toBe("300.0000");
    const reversed = await txs.reverseTransaction(db, owner, id, "2027-04-02");
    expect(reversed.kind).toBe("ok");
    const rev = await row((reversed as { id: string }).id);
    expect(rev).toMatchObject({
      reversalOfId: id,
      bucketId: original.bucketId,
      status: "allocated",
      date: "2027-04-02",
    });
    expect(await realOf(original.bucketId!)).toBe("0.0000");
    // A cancelled payment leaves no real date behind (found in P7: R2 showed it as "13 days late").
    const [b] = await db.select({ d: bucket.realDate }).from(bucket).where(eq(bucket.id, original.bucketId!));
    expect(b!.d).toBeNull();
    expect(await balanceOf(acct)).toBe(1000);
    expect((await txs.reverseTransaction(db, owner, id, "2027-04-02")).kind).toBe("not_reversible");
    expect((await txs.reverseTransaction(db, owner, rev.id, "2027-04-02")).kind).toBe("not_reversible");
    expect((await txs.getTransaction(db, owner, id))!.reversedById).toBe(rev.id);
  });

  it("AC-16.4 a reversal dated today, outside every budget, stays in the original's bucket and isn't flagged", async () => {
    const owner = await user();
    const acct = await newAccount(owner);
    const prov = await newProvider(owner);
    const { budgetId, itemId, categoryId } = await budgetWithItem(owner, prov);
    const { id } = await saved(owner, expense(acct, prov, { amount: "300" }));
    const original = await row(id);
    const reversed = await txs.reverseTransaction(db, owner, id, "2026-12-17");
    expect(reversed.kind).toBe("ok");
    const revId = (reversed as { id: string }).id;
    const unallocated = await txs.listTransactions(db, owner, query({ allocation: "unallocated" }), "all");
    expect(unallocated.rows.map((r) => r.id)).not.toContain(revId);
    expect((await txs.countTransactions(db, owner)).review).toBe(0);
    expect(await realOf(original.bucketId!)).toBe("0.0000");
    // Regenerating the item's buckets keeps the reversal with its original (P4 regenerate fix).
    await budgets.saveItem(db, owner, budgetId, itemId, item(categoryId, prov, { amount: "2100" }), TODAY);
    const [after, rev] = [await row(id), await row(revId)];
    expect(rev.bucketId).toBe(after.bucketId);
    expect(rev.status).toBe("allocated");
    expect(await realOf(after.bucketId!)).toBe("0.0000");
  });

  it("AC-16.5 a foreign transaction stores the date's rate and base amount; unallocating clears them", async () => {
    const owner = await user();
    const acct = await newAccount(owner, "EUR", "500");
    const prov = await newProvider(owner);
    const { budgetId } = await budgetWithItem(owner, prov);
    const { id } = await saved(owner, expense(acct, prov, { amount: "100", currency: "EUR" }));
    const r = await row(id);
    expect(r).toMatchObject({ fxRate: "1.1000000000", baseAmount: "110.0000", accountAmount: "100.0000" });
    expect(await realOf(r.bucketId!)).toBe("110.0000");
    expect(await budgets.deleteBudget(db, owner, budgetId)).toBe(1);
    expect(await row(id)).toMatchObject({
      status: "confirmed",
      bucketId: null,
      fxRate: null,
      baseAmount: null,
    });
  });

  it("AC-16.5 regenerating an item's buckets keeps the stored rate and base amount", async () => {
    const owner = await user();
    const acct = await newAccount(owner, "EUR");
    const prov = await newProvider(owner);
    const { budgetId, itemId, categoryId } = await budgetWithItem(owner, prov);
    const { id } = await saved(owner, expense(acct, prov, { amount: "100", currency: "EUR" }));
    await budgets.saveItem(db, owner, budgetId, itemId, item(categoryId, prov, { amount: "2100" }), TODAY);
    expect(await row(id)).toMatchObject({
      status: "allocated",
      fxRate: "1.1000000000",
      baseAmount: "110.0000",
    });
  });

  it("AC-16.6 a transfer moves both balances and never lands in a bucket", async () => {
    const owner = await user();
    const from = await newAccount(owner, "USD", "1000");
    const to = await newAccount(owner, "USD", "0");
    const prov = await newProvider(owner);
    await budgetWithItem(owner, prov);
    const result = await saved(owner, {
      ...expense(from, prov),
      type: "transfer",
      providerId: null,
      toAccountId: to,
      amount: "400",
    });
    expect(result.outcome).toEqual({ kind: "none" });
    expect(await row(result.id)).toMatchObject({ status: "confirmed", bucketId: null });
    expect([await balanceOf(from), await balanceOf(to)]).toEqual([600, 400]);
    expect((await txs.countTransactions(db, owner)).review).toBe(0);
  });

  it("D-094 a cross-currency transfer credits the converted amount; no rate refuses the save", async () => {
    const owner = await user();
    const usd = await newAccount(owner, "USD", "1000");
    const eur = await newAccount(owner, "EUR", "0");
    const prov = await newProvider(owner);
    await saved(owner, {
      ...expense(usd, prov),
      type: "transfer",
      providerId: null,
      toAccountId: eur,
      amount: "110",
    });
    expect(await balanceOf(usd)).toBe(890);
    expect(await balanceOf(eur)).toBe(100);
    const noRate = await txs.saveTransaction(
      db,
      owner,
      null,
      expense(usd, prov, { currency: "XAU", amount: "1" }),
    );
    expect(noRate).toEqual({ kind: "no_rate", date: "2027-03-05" });
  });

  it("AC-12.2 / AC-12.3 filters by type, account and an inclusive date range; sorts by the name shown", async () => {
    const owner = await user();
    const checking = await newAccount(owner);
    const card = await newAccount(owner);
    const prov = await newProvider(owner, "Bakery");
    await saved(owner, expense(checking, prov, { date: "2027-03-01", description: "Zebra" }));
    await saved(owner, expense(checking, prov, { date: "2027-03-15" })); // shown as "Bakery"
    await saved(owner, expense(card, prov, { date: "2027-03-31", description: "apple" }));
    await saved(
      owner,
      expense(checking, prov, { type: "transfer", providerId: null, toAccountId: card, date: "2027-04-01" }),
    );
    const dates = async (params: Record<string, string>) =>
      (await txs.listTransactions(db, owner, query(params), "all")).rows.map((r) => r.date);
    expect(await dates({ from: "2027-03-01", to: "2027-03-31" })).toEqual([
      "2027-03-31",
      "2027-03-15",
      "2027-03-01",
    ]);
    expect(await dates({ from: "2027-03-16" })).toEqual(["2027-04-01", "2027-03-31"]);
    expect(await dates({ to: "2027-03-14" })).toEqual(["2027-03-01"]);
    expect(await dates({ type: "transfer" })).toEqual(["2027-04-01"]);
    expect(await dates({ account: card })).toEqual(["2027-04-01", "2027-03-31"]);
    expect(await dates({ type: "expense", sort: "name", dir: "asc" })).toEqual([
      "2027-03-31",
      "2027-03-15",
      "2027-03-01",
    ]);
  });

  it("D-095 a Needs-review transaction is allocated by hand to the item picked", async () => {
    const owner = await user();
    const acct = await newAccount(owner);
    const linked = await newProvider(owner, "Landlord");
    const other = await newProvider(owner, "Grocer");
    const { itemId } = await budgetWithItem(owner, linked);
    const { id } = await saved(owner, expense(acct, other, { amount: "50" }));
    const result = await txs.allocateManually(db, owner, id, itemId);
    expect(result).toMatchObject({ kind: "ok", outcome: { kind: "allocated", itemName: "Rent" } });
    const r = await row(id);
    expect(r.status).toBe("allocated");
    expect(await realOf(r.bucketId!)).toBe("50.0000");
    expect((await txs.allocateManually(db, owner, id, itemId)).kind).toBe("locked");
  });

  it("AC-18.5 a Pending transaction counts only once confirmed: balance, then the rule", async () => {
    const owner = await user();
    const acct = await newAccount(owner, "USD", "1000");
    const prov = await newProvider(owner);
    await budgetWithItem(owner, prov);
    const [pending] = await db
      .insert(transaction)
      .values({
        userId: owner,
        type: "expense",
        date: "2027-03-05",
        amount: "75",
        accountAmount: "75",
        currency: "USD",
        accountId: acct,
        providerId: prov,
        source: "statement",
        status: "pending",
      })
      .returning({ id: transaction.id });
    expect((await txs.countTransactions(db, owner)).pending).toBe(1);
    expect(await balanceOf(acct)).toBe(1000);
    expect(await txs.confirmTransactions(db, owner, [pending!.id])).toBe(1);
    expect(await row(pending!.id)).toMatchObject({ status: "allocated" });
    expect(await balanceOf(acct)).toBe(925);
    expect(await txs.confirmTransactions(db, owner, [pending!.id])).toBe(0);
  });

  it("AC-16.8 the same confirm, delete, reversal or edit submitted twice at once moves the balance once", async () => {
    const owner = await user();
    const acct = await newAccount(owner, "USD", "1000");
    const prov = await newProvider(owner);
    const other = await newProvider(owner, "Grocer");
    await budgetWithItem(owner, prov);
    const twice = <T>(run: () => Promise<T>) => Promise.all([run(), run()]);

    const [pending] = await db
      .insert(transaction)
      .values({
        userId: owner,
        type: "expense",
        date: "2027-03-05",
        amount: "75",
        accountAmount: "75",
        currency: "USD",
        accountId: acct,
        providerId: prov,
        source: "statement",
        status: "pending",
      })
      .returning({ id: transaction.id });
    const confirms = await twice(() => txs.confirmTransactions(db, owner, [pending!.id]));
    expect(confirms.sort()).toEqual([0, 1]);
    expect(await balanceOf(acct)).toBe(925);

    const reversals = await twice(() => txs.reverseTransaction(db, owner, pending!.id, TODAY));
    expect(reversals.map((r) => r.kind).sort()).toEqual(["not_reversible", "ok"]);
    expect(await balanceOf(acct)).toBe(1000);

    const { id } = await saved(owner, expense(acct, other, { amount: "40" }));
    expect(await balanceOf(acct)).toBe(960);
    await twice(() => txs.saveTransaction(db, owner, id, expense(acct, other, { amount: "50" })));
    expect(await balanceOf(acct)).toBe(950);
    const deletes = await twice(() => txs.deleteTransaction(db, owner, id));
    expect(deletes.sort()).toEqual(["deleted", "not_found"]);
    expect(await balanceOf(acct)).toBe(1000);
  });

  it("AC-13.13 two expenses saved at once both count in their bucket", async () => {
    const owner = await user();
    const acct = await newAccount(owner, "USD", "1000");
    const prov = await newProvider(owner);
    await budgetWithItem(owner, prov);
    const [a] = await Promise.all([
      saved(owner, expense(acct, prov, { amount: "10" })),
      saved(owner, expense(acct, prov, { amount: "20" })),
      saved(owner, expense(acct, prov, { amount: "30" })),
    ]);
    expect(Number(await realOf((await row(a.id)).bucketId!))).toBe(60);
    expect(await balanceOf(acct)).toBe(940);
  });

  it("AC-16.4 a reversal pair unallocated by a budget change isn't flagged and can't be allocated one half at a time", async () => {
    const owner = await user();
    const acct = await newAccount(owner);
    const prov = await newProvider(owner);
    const { budgetId, itemId } = await budgetWithItem(owner, prov);
    const { id } = await saved(owner, expense(acct, prov));
    const reversal = await txs.reverseTransaction(db, owner, id, "2027-04-02");
    if (reversal.kind !== "ok") throw new Error(reversal.kind);
    await budgets.deleteItem(db, owner, budgetId, itemId, TODAY);
    expect(await row(id)).toMatchObject({ status: "confirmed", bucketId: null });
    expect((await txs.countTransactions(db, owner)).review).toBe(0);
    const unallocated = await txs.listTransactions(db, owner, query({ allocation: "unallocated" }), "all");
    expect(unallocated.total).toBe(2);
    expect(await txs.allocateManually(db, owner, id, itemId)).toEqual({ kind: "locked" });
    expect(await txs.allocateManually(db, owner, reversal.id, itemId)).toEqual({ kind: "locked" });
  });

  it("D-097 a late entry dated inside a budget that has ended still allocates", async () => {
    const owner = await user();
    const acct = await newAccount(owner);
    const prov = await newProvider(owner);
    await budgetWithItem(owner, prov, { start: "2026-01-01", end: "2026-06-30", today: "2025-12-20" });
    const result = await saved(owner, expense(acct, prov, { date: "2026-03-10" }));
    expect(result.outcome).toEqual({ kind: "allocated", itemName: "Rent" });
  });

  it("D-098 the base currency can't change once transactions are allocated", async () => {
    const owner = await user();
    const acct = await newAccount(owner);
    const prov = await newProvider(owner);
    const { budgetId } = await budgetWithItem(owner, prov);
    await saved(owner, expense(acct, prov));
    const result = await budgets.updateBudget(
      db,
      owner,
      budgetId,
      budgetInput("2027-01-01", "2027-12-31", "EUR"),
      TODAY,
    );
    expect(result.kind).toBe("currency_locked");
  });

  it("AC-10.4 / AC-11.4 archived payors and providers can't be used on a new transaction", async () => {
    const owner = await user();
    const acct = await newAccount(owner);
    const archived = await newProvider(owner, "Old", true);
    const result = await txs.saveTransaction(db, owner, null, expense(acct, archived));
    expect(result).toMatchObject({ kind: "invalid", field: "providerId" });
  });

  it("rule 1: another user's transactions, accounts and counterparties are out of reach", async () => {
    const owner = await user();
    const stranger = await user();
    const acct = await newAccount(owner);
    const prov = await newProvider(owner);
    const income = await saved(owner, {
      ...expense(acct, prov, { date: "2026-06-01" }),
      type: "income",
      providerId: null,
      payorId: await newPayor(owner),
    });
    expect(await txs.getTransaction(db, stranger, income.id)).toBeNull();
    expect(await txs.deleteTransaction(db, stranger, income.id)).toBe("not_found");
    expect((await txs.reverseTransaction(db, stranger, income.id, TODAY)).kind).toBe("not_found");
    expect((await txs.allocateManually(db, stranger, income.id, income.id)).kind).toBe("not_found");
    expect(await txs.confirmTransactions(db, stranger, [income.id])).toBe(0);
    expect((await txs.saveTransaction(db, stranger, income.id, expense(acct, prov))).kind).toBe("not_found");
    const strangerAcct = await newAccount(stranger);
    expect(await txs.saveTransaction(db, stranger, null, expense(strangerAcct, prov))).toMatchObject({
      kind: "invalid",
      field: "providerId",
    });
    expect((await txs.listTransactions(db, stranger, query(), "all")).total).toBe(0);
  });

  it("AC-08.4 deleting a user removes their allocated transactions despite the immutability trigger", async () => {
    const owner = await createAuthUser(db, true);
    const acct = await newAccount(owner);
    const prov = await newProvider(owner);
    await budgetWithItem(owner, prov);
    const { id } = await saved(owner, expense(acct, prov));
    expect((await row(id)).status).toBe("allocated");
    await deleteAuthUser(db, owner);
    const left = await db.select().from(transaction).where(eq(transaction.userId, owner));
    expect(left).toHaveLength(0);
  });
});
