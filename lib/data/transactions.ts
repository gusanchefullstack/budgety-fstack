import "server-only";
import {
  aliasedTable,
  and,
  count,
  desc,
  eq,
  exists,
  gte,
  inArray,
  isNull,
  lte,
  ne,
  not,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import type { Database } from "@/lib/data/db";
import {
  account,
  allocationSuggestion,
  budget,
  budgetItem,
  bucket,
  category,
  payor,
  provider,
  transaction,
} from "@/db/schema";
import { refreshReal, type Db, type Tx } from "@/lib/data/budgets";
import { rateFor } from "@/lib/data/fx";
import { orderFor, textSearch, type Page } from "@/lib/data/listing";
import { applyRule, manualTarget, type CandidateItem, type RuleOutcome } from "@/lib/domain/allocation";
import { PAYOR_CATEGORY_LABELS } from "@/lib/domain/entities";
import { CATEGORY_LABELS } from "@/lib/domain/providers";
import type { IsoDate } from "@/lib/domain/dates";
import { convert } from "@/lib/domain/fx";
import { transferSides } from "@/lib/domain/transfers";
import { clampPage, type ListQuery } from "@/lib/domain/listQuery";
import {
  balanceDeltas,
  canEdit,
  canReverse,
  invertDeltas,
  mergeDeltas,
  transactionTitle,
  type BalanceDelta,
  type TransactionInput,
  type TransactionListSpec,
  type TransactionSource,
  type TransactionTab,
  type TransactionView,
} from "@/lib/domain/transactions";

type Row = typeof transaction.$inferSelect;
type TxQuery = ListQuery<TransactionListSpec["sorts"][number], keyof TransactionListSpec["filters"]>;

const toAccount = aliasedTable(account, "to_account");

// ── Where a transaction stands (D-097) ───────────────────────────────────────────────────────────────

// A non-draft budget of the same user covers the transaction's date.
const inBudget = exists(
  sql`(select 1 from ${budget} b where b.user_id = ${transaction.userId} and b.status <> 'draft'
       and ${transaction.date} between b.start_date and b.end_date)`,
);
const confirmedFlow = and(eq(transaction.status, "confirmed"), ne(transaction.type, "transfer"));
// A reversal or a reversed original. If a budget change unallocates the pair it still nets to 0, so there is
// nothing to review: allocating only one half would leave its bucket off by the full amount.
const inReversalPair = sql`(${transaction.reversalOfId} is not null or exists
  (select 1 from ${transaction} rv where rv.reversal_of_id = ${transaction.id}))`;
// AC-18.2: confirmed income/expense inside a budget that the rule couldn't place.
export const needsReviewSql = and(confirmedFlow, inBudget, not(inReversalPair));
// AC-16.7: confirmed income/expense outside every budget.
const unallocatedSql = and(confirmedFlow, or(not(inBudget), inReversalPair));

function tabCondition(tab: TransactionTab): SQL | undefined {
  if (tab === "review") return needsReviewSql;
  return undefined;
}

function listConditions(userId: string, query: TxQuery, tab: TransactionTab): SQL | undefined {
  const f = query.filters;
  return and(
    eq(transaction.userId, userId),
    tabCondition(tab),
    textSearch(query.q, [transaction.description, payor.name, provider.name]),
    f.type ? eq(transaction.type, f.type as Row["type"]) : undefined,
    f.account ? or(eq(transaction.accountId, f.account), eq(transaction.toAccountId, f.account)) : undefined,
    f.bucket ? eq(transaction.bucketId, f.bucket) : undefined,
    f.currency ? eq(transaction.currency, f.currency) : undefined,
    f.from ? gte(transaction.date, f.from) : undefined,
    f.to ? lte(transaction.date, f.to) : undefined,
    f.allocation === "allocated"
      ? eq(transaction.status, "allocated")
      : f.allocation === "unallocated"
        ? unallocatedSql
        : undefined,
  );
}

function baseSelect(db: Database) {
  return db
    .select({
      tx: transaction,
      account: { id: account.id, name: account.name, currency: account.currency },
      toAccount: { id: toAccount.id, name: toAccount.name, currency: toAccount.currency },
      payor: { id: payor.id, name: payor.name, domain: payor.domain },
      provider: { id: provider.id, name: provider.name, domain: provider.domain },
      bucket: { id: bucket.id, periodStart: bucket.periodStart, periodEnd: bucket.periodEnd },
      item: { id: budgetItem.id, name: budgetItem.name },
      budget: { id: budget.id, name: budget.name, baseCurrency: budget.baseCurrency },
      reversedById: sql<
        string | null
      >`(select r.id from ${transaction} r where r.reversal_of_id = ${transaction.id})`,
      needsReview: sql<boolean>`coalesce(${needsReviewSql}, false)`,
    })
    .from(transaction)
    .innerJoin(account, eq(account.id, transaction.accountId))
    .leftJoin(toAccount, eq(toAccount.id, transaction.toAccountId))
    .leftJoin(payor, eq(payor.id, transaction.payorId))
    .leftJoin(provider, eq(provider.id, transaction.providerId))
    .leftJoin(bucket, eq(bucket.id, transaction.bucketId))
    .leftJoin(budgetItem, eq(budgetItem.id, bucket.itemId))
    .leftJoin(category, eq(category.id, budgetItem.categoryId))
    .leftJoin(budget, eq(budget.id, category.budgetId));
}

// Written out: drizzle infers \`never\` for this many joins with nested selections.
type Joined = {
  tx: Row;
  account: { id: string; name: string; currency: string };
  toAccount: { id: string; name: string; currency: string } | null;
  payor: { id: string; name: string; domain: string | null } | null;
  provider: { id: string; name: string; domain: string | null } | null;
  bucket: { id: string; periodStart: string; periodEnd: string } | null;
  item: { id: string; name: string } | null;
  budget: { id: string; name: string; baseCurrency: string } | null;
  reversedById: string | null;
  needsReview: boolean;
};

async function rowsOf(query: PromiseLike<unknown>): Promise<Joined[]> {
  return (await query) as Joined[];
}

function view(r: Joined): TransactionView {
  const t = r.tx;
  const counterparty = r.payor?.id ? r.payor : r.provider?.id ? r.provider : null;
  return {
    id: t.id,
    type: t.type,
    date: t.date,
    amount: t.amount,
    currency: t.currency,
    description: t.description,
    status: t.status,
    source: t.source,
    account: r.account,
    toAccount: r.toAccount?.id ? r.toAccount : null,
    counterparty,
    accountAmount: t.accountAmount,
    toAccountAmount: t.toAccountAmount,
    fxRate: t.fxRate,
    baseAmount: t.baseAmount,
    allocation:
      r.bucket?.id && r.item?.id && r.budget?.id
        ? {
            budgetId: r.budget.id,
            budgetName: r.budget.name,
            baseCurrency: r.budget.baseCurrency,
            itemId: r.item.id,
            itemName: r.item.name,
            bucketId: r.bucket.id,
            periodStart: r.bucket.periodStart,
            periodEnd: r.bucket.periodEnd,
          }
        : null,
    reversalOfId: t.reversalOfId,
    reversedById: r.reversedById ?? null,
    needsReview: Boolean(r.needsReview),
    createdAt: t.createdAt,
  };
}

// ── Reads ────────────────────────────────────────────────────────────────────────────────────────────

export async function listTransactions(
  db: Database,
  userId: string,
  query: TxQuery,
  tab: TransactionTab,
): Promise<Page<TransactionView>> {
  const where = listConditions(userId, query, tab);
  const [totalRow] = await db
    .select({ n: count() })
    .from(transaction)
    .leftJoin(payor, eq(payor.id, transaction.payorId))
    .leftJoin(provider, eq(provider.id, transaction.providerId))
    .where(where);
  const total = totalRow?.n ?? 0;
  const page = clampPage(query.page, total, query.size);
  const sortColumn =
    query.sort === "amount"
      ? transaction.amount
      : query.sort === "created"
        ? transaction.createdAt
        : query.sort === "name"
          ? // The name a row shows (transactionTitle).
            sql`lower(coalesce(nullif(${transaction.description}, ''), ${payor.name}, ${provider.name}, ${transaction.type}::text))`
          : transaction.date;
  const rows = await rowsOf(
    baseSelect(db)
      .where(where)
      .orderBy(...orderFor(sortColumn, query.dir, transaction.createdAt), desc(transaction.id))
      .limit(query.size)
      .offset((page - 1) * query.size),
  );
  return { rows: rows.map(view), total, page };
}

export async function countTransactions(
  db: Database,
  userId: string,
): Promise<Record<TransactionTab, number>> {
  const [row] = await db
    .select({
      all: count(),
      review: sql<number>`count(*) filter (where ${needsReviewSql})`.mapWith(Number),
    })
    .from(transaction)
    .where(eq(transaction.userId, userId));
  return { all: row?.all ?? 0, review: row?.review ?? 0 };
}

export async function getTransaction(
  db: Database,
  userId: string,
  id: string,
): Promise<TransactionView | null> {
  const [row] = await rowsOf(
    baseSelect(db)
      .where(and(eq(transaction.id, id), eq(transaction.userId, userId)))
      .limit(1),
  );
  return row ? view(row) : null;
}

// AC-21.1: the last N transactions recorded.
export async function recentTransactions(
  db: Database,
  userId: string,
  limit: number,
): Promise<TransactionView[]> {
  const rows = await rowsOf(
    baseSelect(db)
      .where(eq(transaction.userId, userId))
      .orderBy(desc(transaction.createdAt), desc(transaction.id))
      .limit(limit),
  );
  return rows.map(view);
}

// ── The budget a date falls in, with its items (D-097) ───────────────────────────────────────────────

export type CoveringBudget = { id: string; name: string; baseCurrency: string; items: CandidateItem[] };

export async function budgetCovering(db: Db, userId: string, date: IsoDate): Promise<CoveringBudget | null> {
  const [b] = await db
    .select({ id: budget.id, name: budget.name, baseCurrency: budget.baseCurrency })
    .from(budget)
    .where(
      and(
        eq(budget.userId, userId),
        ne(budget.status, "draft"),
        sql`${date}::date between ${budget.startDate} and ${budget.endDate}`,
      ),
    )
    .limit(1);
  return b ? withItems(db, b) : null;
}

async function withItems(
  db: Db,
  b: { id: string; name: string; baseCurrency: string },
): Promise<CoveringBudget> {
  const items = await db
    .select({
      id: budgetItem.id,
      name: budgetItem.name,
      kind: category.kind,
      payorId: budgetItem.payorId,
      providerId: budgetItem.providerId,
      categoryName: category.name,
      isCategoryLine: budgetItem.isCategoryLine,
    })
    .from(budgetItem)
    .innerJoin(category, eq(category.id, budgetItem.categoryId))
    .where(eq(category.budgetId, b.id))
    .orderBy(budgetItem.name);
  const buckets = items.length
    ? await db
        .select({
          id: bucket.id,
          itemId: bucket.itemId,
          periodStart: bucket.periodStart,
          periodEnd: bucket.periodEnd,
        })
        .from(bucket)
        .where(
          inArray(
            bucket.itemId,
            items.map((i) => i.id),
          ),
        )
    : [];
  return {
    ...b,
    items: items.map((i) => ({ ...i, buckets: buckets.filter((bk) => bk.itemId === i.id) })),
  };
}

// ── Writes ───────────────────────────────────────────────────────────────────────────────────────────

export type TxWriteResult =
  | { kind: "ok"; id: string; outcome: AllocationOutcome }
  | { kind: "not_found" }
  | { kind: "locked" }
  | { kind: "no_rate"; date: IsoDate }
  | {
      kind: "invalid";
      field: "accountId" | "toAccountId" | "payorId" | "providerId" | "itemId";
      message: string;
    };

// What happened to allocation after a write, for the message the user sees.
export type AllocationOutcome =
  { kind: "allocated"; itemName: string } | { kind: "review" } | { kind: "none" };

async function applyDeltas(db: Db, deltas: BalanceDelta[]): Promise<void> {
  for (const d of mergeDeltas(deltas)) {
    await db
      .update(account)
      .set({ balance: sql`${account.balance} + ${d.delta}::numeric` })
      .where(eq(account.id, d.accountId));
  }
}

function deltasOf(
  row: Pick<
    Row,
    "type" | "status" | "accountId" | "toAccountId" | "accountAmount" | "toAccountAmount" | "reversalOfId"
  >,
): BalanceDelta[] {
  return balanceDeltas({
    type: row.type,
    status: row.status,
    accountId: row.accountId,
    toAccountId: row.toAccountId,
    accountAmount: row.accountAmount,
    toAccountAmount: row.toAccountAmount,
    isReversal: row.reversalOfId !== null,
  });
}

type Owned = { accountCurrency: string; toAccountCurrency: string | null };

// The accounts and counterparty must be the user's; new links must not be archived (AC-10.4, AC-11.4) unless
// the transaction already had them.
async function checkLinks(
  db: Database,
  userId: string,
  input: TransactionInput,
  existing: Row | null,
): Promise<Owned | Extract<TxWriteResult, { kind: "invalid" }>> {
  const usable = <T extends { userId: string; archivedAt: Date | null; id: string }>(
    row: T | undefined,
    current: string | null,
  ) => row && row.userId === userId && (row.archivedAt === null || row.id === current);
  const ids = [input.accountId, input.toAccountId].filter((v): v is string => Boolean(v));
  const accounts = await db.select().from(account).where(inArray(account.id, ids));
  const from = accounts.find((a) => a.id === input.accountId);
  if (!usable(from, existing?.accountId ?? null) || !from)
    return { kind: "invalid", field: "accountId", message: "Choose one of your accounts" };
  let toCurrency: string | null = null;
  if (input.toAccountId) {
    const to = accounts.find((a) => a.id === input.toAccountId);
    if (!usable(to, existing?.toAccountId ?? null) || !to)
      return { kind: "invalid", field: "toAccountId", message: "Choose one of your accounts" };
    toCurrency = to.currency;
  }
  if (input.payorId) {
    const [p] = await db.select().from(payor).where(eq(payor.id, input.payorId));
    if (!usable(p, existing?.payorId ?? null))
      return { kind: "invalid", field: "payorId", message: "Choose one of your payors" };
  }
  if (input.providerId) {
    const [p] = await db.select().from(provider).where(eq(provider.id, input.providerId));
    if (!usable(p, existing?.providerId ?? null))
      return { kind: "invalid", field: "providerId", message: "Choose one of your providers" };
  }
  return { accountCurrency: from.currency, toAccountCurrency: toCurrency };
}

// D-094: the amount in the account's (and target account's) currency at the transaction date's rate.
async function accountAmounts(
  db: Database,
  input: TransactionInput,
  owned: Owned,
): Promise<{ accountAmount: string; toAccountAmount: string | null } | null> {
  const into = async (currency: string) => {
    const rate = await rateFor(db, input.currency, currency, input.date);
    return rate ? convert(input.amount, rate.rate, currency) : null;
  };
  const accountAmount = await into(owned.accountCurrency);
  if (accountAmount === null || Number(accountAmount) <= 0) return null;
  if (!owned.toAccountCurrency) return { accountAmount, toAccountAmount: null };
  const toAccountAmount = await into(owned.toAccountCurrency);
  if (toAccountAmount === null || Number(toAccountAmount) <= 0) return null;
  return { accountAmount, toAccountAmount };
}

type Placement = { bucketId: string; itemName: string; fxRate: string; baseAmount: string };

// Rule 11: the base amount at the transaction date's rate, computed when it's allocated. No rate → no
// allocation (it stays in Needs review).
async function priced(
  db: Database,
  tx: { amount: string; currency: string; date: IsoDate },
  baseCurrency: string,
  target: { bucketId: string; itemName: string },
): Promise<Placement | null> {
  const rate = await rateFor(db, tx.currency, baseCurrency, tx.date);
  if (!rate) return null;
  return { ...target, fxRate: rate.rate, baseAmount: convert(tx.amount, rate.rate, baseCurrency) };
}

// PL-02: the label of the payor's (income) or provider's (expense) category, for the category fallback.
export async function counterpartyCategory(
  db: Db,
  tx: { type: Row["type"]; payorId: string | null; providerId: string | null },
): Promise<string | null> {
  if (tx.type === "income" && tx.payorId) {
    const [p] = await db.select({ category: payor.category }).from(payor).where(eq(payor.id, tx.payorId));
    return p ? PAYOR_CATEGORY_LABELS[p.category] : null;
  }
  if (tx.type === "expense" && tx.providerId) {
    const [p] = await db
      .select({ category: provider.category })
      .from(provider)
      .where(eq(provider.id, tx.providerId));
    return p ? CATEGORY_LABELS[p.category] : null;
  }
  return null;
}

// AC-18.1: run the rule for a confirmed income/expense; returns where it goes, priced.
async function ruleFor(
  db: Database,
  userId: string,
  tx: {
    type: Row["type"];
    date: IsoDate;
    amount: string;
    currency: string;
    payorId: string | null;
    providerId: string | null;
  },
): Promise<{ outcome: RuleOutcome; placement: Placement | null }> {
  const covering = tx.type === "transfer" ? null : await budgetCovering(db, userId, tx.date);
  const label = covering ? await counterpartyCategory(db, tx) : null;
  const outcome = applyRule({ ...tx, counterpartyCategory: label }, covering?.items ?? null);
  if (outcome.kind !== "allocate" || !covering) return { outcome, placement: null };
  const placement = await priced(db, tx, covering.baseCurrency, outcome);
  return { outcome, placement };
}

function outcomeOf(rule: { outcome: RuleOutcome; placement: Placement | null }): AllocationOutcome {
  if (rule.placement) return { kind: "allocated", itemName: rule.placement.itemName };
  return rule.outcome.kind === "none" ? { kind: "none" } : { kind: "review" };
}

function allocationSet(p: Placement | null, status: Row["status"]) {
  return p
    ? { status: "allocated" as const, bucketId: p.bucketId, fxRate: p.fxRate, baseAmount: p.baseAmount }
    : { status, bucketId: null, fxRate: null, baseAmount: null };
}

async function ownedRow(db: Db, userId: string, id: string): Promise<Row | null> {
  const [row] = await db
    .select()
    .from(transaction)
    .where(and(eq(transaction.id, id), eq(transaction.userId, userId)))
    .limit(1);
  return row ?? null;
}

// The same row, locked until the DB transaction ends. Every write re-reads it this way before touching
// balances, so a double submit or a second tab can't move them twice.
async function lockedRow(tx: Tx, userId: string, id: string): Promise<Row | null> {
  const [row] = await tx
    .select()
    .from(transaction)
    .where(and(eq(transaction.id, id), eq(transaction.userId, userId)))
    .for("update");
  return row ?? null;
}

// Whether a row changed between being read (and priced) and being locked.
function changed(before: Row, after: Row): boolean {
  return JSON.stringify(before) !== JSON.stringify(after);
}

async function reversedBy(db: Db, id: string): Promise<string | null> {
  const [row] = await db
    .select({ id: transaction.id })
    .from(transaction)
    .where(eq(transaction.reversalOfId, id));
  return row?.id ?? null;
}

// AC-16.1 (manual → Confirmed), AC-16.2, AC-16.3 (no edits once Allocated), AC-16.8 (balances), AC-18.1/18.2.
export async function saveTransaction(
  db: Database,
  userId: string,
  id: string | null,
  input: TransactionInput,
  source: TransactionSource = "manual",
): Promise<TxWriteResult> {
  const existing = id ? await ownedRow(db, userId, id) : null;
  if (id && !existing) return { kind: "not_found" };
  if (existing && !canEdit({ ...existing, reversedById: await reversedBy(db, existing.id) }))
    return { kind: "locked" };
  const owned = await checkLinks(db, userId, input, existing);
  if ("kind" in owned) return owned;
  const amounts = await accountAmounts(db, input, owned);
  if (!amounts) return { kind: "no_rate", date: input.date };

  const status = existing?.status === "pending" ? "pending" : "confirmed";
  const rule =
    status === "confirmed"
      ? await ruleFor(db, userId, input)
      : { outcome: { kind: "none" } as RuleOutcome, placement: null };
  const values = {
    ...input,
    ...amounts,
    reversalOfId: null,
    ...allocationSet(rule.placement, status),
  };

  const written = await db.transaction(async (tx): Promise<{ id: string } | "not_found" | "locked"> => {
    let rowId: string;
    let undo: BalanceDelta[] = [];
    if (existing) {
      const current = await lockedRow(tx, userId, existing.id);
      if (!current) return "not_found";
      // The status decided above whether the rule runs; if it moved on since, the user must look again.
      if (
        current.status !== existing.status ||
        !canEdit({ ...current, reversedById: await reversedBy(tx, current.id) })
      )
        return "locked";
      undo = invertDeltas(deltasOf(current));
      await tx.update(transaction).set(values).where(eq(transaction.id, existing.id));
      rowId = existing.id;
    } else {
      const [row] = await tx
        .insert(transaction)
        .values({ ...values, userId, source })
        .returning({ id: transaction.id });
      if (!row) throw new Error("[data/saveTransaction] insert returned no row");
      rowId = row.id;
    }
    await applyDeltas(tx, [...undo, ...deltasOf(values)]);
    if (rule.placement) await refreshReal(tx, [rule.placement.bucketId]);
    return { id: rowId };
  });
  if (typeof written === "string") return { kind: written };
  return { kind: "ok", id: written.id, outcome: outcomeOf(rule) };
}

export async function deleteTransaction(
  db: Database,
  userId: string,
  id: string,
): Promise<"deleted" | "not_found" | "locked"> {
  return db.transaction(async (tx) => {
    const existing = await lockedRow(tx, userId, id);
    if (!existing) return "not_found";
    if (!canEdit({ ...existing, reversedById: await reversedBy(tx, id) })) return "locked";
    await tx.delete(transaction).where(eq(transaction.id, id));
    await applyDeltas(tx, invertDeltas(deltasOf(existing)));
    return "deleted";
  });
}

// AC-16.4 / D-097: a reversal is dated today and copies the original's amounts, rate and bucket, so the
// pair nets to exactly 0; the balances move back.
export async function reverseTransaction(
  db: Database,
  userId: string,
  id: string,
  today: IsoDate,
): Promise<{ kind: "ok"; id: string } | { kind: "not_found" } | { kind: "not_reversible" }> {
  try {
    return await db.transaction(async (tx) => {
      const original = await lockedRow(tx, userId, id);
      if (!original) return { kind: "not_found" };
      if (!canReverse({ ...original, reversedById: await reversedBy(tx, id) }))
        return { kind: "not_reversible" };
      const title = transactionTitle({
        description: original.description,
        counterparty: null,
        type: original.type,
        toAccount: null,
      });
      const [row] = await tx
        .insert(transaction)
        .values({
          userId,
          type: original.type,
          date: today,
          amount: original.amount,
          currency: original.currency,
          description: `Reversal: ${title}`.slice(0, 200),
          accountId: original.accountId,
          toAccountId: original.toAccountId,
          payorId: original.payorId,
          providerId: original.providerId,
          source: "manual",
          status: "allocated",
          bucketId: original.bucketId,
          fxRate: original.fxRate,
          baseAmount: original.baseAmount,
          accountAmount: original.accountAmount,
          toAccountAmount: original.toAccountAmount,
          reversalOfId: original.id,
        })
        .returning();
      if (!row) throw new Error("[data/reverseTransaction] insert returned no row");
      await applyDeltas(tx, deltasOf(row));
      if (original.bucketId) await refreshReal(tx, [original.bucketId]);
      return { kind: "ok", id: row.id };
    });
  } catch (error) {
    // transaction_reversal_uq: a second reversal raced this one.
    if (
      (error as { code?: string; cause?: { code?: string } }).code === "23505" ||
      (error as { cause?: { code?: string } }).cause?.code === "23505"
    )
      return { kind: "not_reversible" };
    throw error;
  }
}

// D-095: allocate a Needs-review transaction to an item the user picked; the bucket follows from the date.
export async function allocateManually(
  db: Database,
  userId: string,
  id: string,
  itemId: string,
): Promise<TxWriteResult> {
  const row = await ownedRow(db, userId, id);
  if (!row) return { kind: "not_found" };
  // A reversal pair nets to 0 as it is; allocating one half would break that.
  if (row.status !== "confirmed" || row.type === "transfer" || row.reversalOfId || (await reversedBy(db, id)))
    return { kind: "locked" };
  const covering = await budgetCovering(db, userId, row.date);
  const item = covering?.items.find((i) => i.id === itemId);
  if (!covering || !item)
    return { kind: "invalid", field: "itemId", message: "Choose an item of this budget" };
  const target = manualTarget(row, item);
  if ("error" in target)
    return {
      kind: "invalid",
      field: "itemId",
      message:
        target.error === "kind"
          ? "Choose an item of the same kind"
          : "The transaction's date is outside this item's buckets.",
    };
  const placement = await priced(db, row, covering.baseCurrency, {
    bucketId: target.bucketId,
    itemName: item.name,
  });
  if (!placement) return { kind: "no_rate", date: row.date };
  const done = await db.transaction(async (tx) => {
    const current = await lockedRow(tx, userId, id);
    if (!current || changed(row, current)) return false;
    await tx.update(transaction).set(allocationSet(placement, "confirmed")).where(eq(transaction.id, id));
    await refreshReal(tx, [placement.bucketId]);
    return true;
  });
  if (!done) return { kind: "locked" };
  return { kind: "ok", id, outcome: { kind: "allocated", itemName: item.name } };
}

// AC-18.5: confirming a Pending transaction moves balances, then runs the rule. Returns how many confirmed.
export async function confirmTransactions(db: Database, userId: string, ids: string[]): Promise<number> {
  if (ids.length === 0) return 0;
  const rows = await db
    .select()
    .from(transaction)
    .where(
      and(eq(transaction.userId, userId), inArray(transaction.id, ids), eq(transaction.status, "pending")),
    );
  let confirmed = 0;
  for (const row of rows) {
    const rule = await ruleFor(db, userId, row);
    const set = allocationSet(rule.placement, "confirmed");
    const done = await db.transaction(async (tx) => {
      const current = await lockedRow(tx, userId, row.id);
      if (!current || changed(row, current)) return false;
      await tx.update(transaction).set(set).where(eq(transaction.id, row.id));
      await applyDeltas(tx, deltasOf({ ...row, status: "confirmed" }));
      if (rule.placement) await refreshReal(tx, [rule.placement.bucketId]);
      return true;
    });
    if (done) confirmed += 1;
  }
  return confirmed;
}

// For the S-13 pickers: the user's accounts that aren't archived (and the ones a transaction already uses).
export async function selectableAccounts(db: Database, userId: string, keep: string[] = []) {
  return db
    .select({ id: account.id, name: account.name, currency: account.currency })
    .from(account)
    .where(
      and(
        eq(account.userId, userId),
        keep.length ? or(isNull(account.archivedAt), inArray(account.id, keep)) : isNull(account.archivedAt),
      ),
    )
    .orderBy(account.name);
}

// ── Transfers found in imports (PL-01, D-144) ────────────────────────────────────────────────────────

const centsOf = (amount: string | null) => Math.round(Number(amount ?? 0) * 100);

// The saved incomes and expenses that could be the other half of a statement row, in the user's other open
// accounts of the same currency, signed from their account's side. Only a confirmed one (so not allocated)
// outside a reversal pair can be joined.
export async function transferHalves(
  db: Db,
  userId: string,
  input: { currency: string; from: IsoDate; to: IsoDate; excludeAccountId: string | null },
): Promise<
  { id: string; accountId: string; accountName: string; date: IsoDate; cents: number; joinable: boolean }[]
> {
  const rows = await db
    .select({
      id: transaction.id,
      type: transaction.type,
      status: transaction.status,
      paired: sql<boolean>`${inReversalPair}`,
      accountId: transaction.accountId,
      accountName: account.name,
      date: transaction.date,
      accountAmount: transaction.accountAmount,
    })
    .from(transaction)
    .innerJoin(account, eq(account.id, transaction.accountId))
    .where(
      and(
        eq(transaction.userId, userId),
        ne(transaction.type, "transfer"),
        eq(account.currency, input.currency),
        isNull(account.archivedAt),
        gte(transaction.date, input.from),
        lte(transaction.date, input.to),
        input.excludeAccountId ? ne(transaction.accountId, input.excludeAccountId) : undefined,
      ),
    );
  return rows.map((r) => ({
    id: r.id,
    accountId: r.accountId,
    accountName: r.accountName,
    date: r.date,
    cents: r.type === "income" ? centsOf(r.accountAmount) : -centsOf(r.accountAmount),
    joinable: r.status === "confirmed" && !r.paired,
  }));
}

// Transfers already recorded on an account, signed from its side: a later statement of that account shows
// the same movement again under its own wording, so a dedupe key can't see it.
export async function transfersOn(
  db: Db,
  accountId: string,
  from: IsoDate,
  to: IsoDate,
): Promise<{ id: string; date: IsoDate; cents: number }[]> {
  const rows = await db
    .select({
      id: transaction.id,
      date: transaction.date,
      accountId: transaction.accountId,
      accountAmount: transaction.accountAmount,
      toAccountAmount: transaction.toAccountAmount,
    })
    .from(transaction)
    .where(
      and(
        eq(transaction.type, "transfer"),
        isNull(transaction.reversalOfId),
        or(eq(transaction.accountId, accountId), eq(transaction.toAccountId, accountId)),
        gte(transaction.date, from),
        lte(transaction.date, to),
      ),
    );
  return rows.map((r) => ({
    id: r.id,
    date: r.date,
    cents: r.accountId === accountId ? -centsOf(r.accountAmount) : centsOf(r.toAccountAmount),
  }));
}

// D-144: the saved half becomes one transfer with the import's account; the statement row isn't added.
// Rechecked under lock: if it was allocated, edited or reversed meanwhile, nothing happens (false) and the
// caller imports the row as usual. Balances move by the difference, in the same DB transaction.
// D-154: for an account opened from a statement, the date its imported rows start: what happened before is
// already in the balance it opened with. Null for other accounts, and when it opened at 0 (its balance is just
// what its transactions moved): a statement that doesn't say its opening balance (most CSVs) opens at 0, so nothing earlier is in it.
export async function statementStart(tx: Tx, accountId: string): Promise<IsoDate | null> {
  const [acct] = await tx.select().from(account).where(eq(account.id, accountId)).for("update");
  if (!acct || acct.source !== "statement") return null;
  const rows = await tx
    .select()
    .from(transaction)
    .where(or(eq(transaction.accountId, accountId), eq(transaction.toAccountId, accountId)));
  const moved = rows
    .flatMap(deltasOf)
    .filter((d) => d.accountId === accountId)
    .reduce((sum, d) => sum + Math.round(Number(d.delta) * 100), 0);
  if (centsOf(acct.balance) === moved) return null;
  // Rows with a hash came from this account's own statements; a joined transfer has the other side's date.
  const dates = rows
    .filter((r) => r.accountId === accountId && r.source === "statement" && r.dedupeHash)
    .map((r) => r.date)
    .sort();
  return dates[0] ?? null;
}

// Moves an account's balance by an amount in cents that no transaction accounts for.
export async function shiftBalance(tx: Tx, accountId: string, cents: number): Promise<void> {
  if (cents !== 0) await applyDeltas(tx, [{ accountId, delta: (cents / 100).toFixed(2) }]);
}

export async function joinAsTransfer(
  tx: Tx,
  userId: string,
  input: { transactionId: string; importAccountId: string; currency: string; cents: number },
): Promise<boolean> {
  const current = await lockedRow(tx, userId, input.transactionId);
  if (!current || current.status !== "confirmed" || current.type === "transfer") return false;
  if (current.reversalOfId || (await reversedBy(tx, current.id))) return false;
  if (current.accountId === input.importAccountId) return false;
  const [own] = await tx
    .select({ currency: account.currency })
    .from(account)
    .where(and(eq(account.id, current.accountId), eq(account.userId, userId), isNull(account.archivedAt)));
  if (!own || own.currency !== input.currency) return false;
  const saved = current.type === "income" ? centsOf(current.accountAmount) : -centsOf(current.accountAmount);
  if (saved !== -input.cents) return false;

  const amount = (Math.abs(input.cents) / 100).toFixed(2);
  const sides = transferSides(input.importAccountId, current.accountId, input.cents);
  const values = {
    type: "transfer" as const,
    ...sides,
    amount,
    currency: input.currency,
    accountAmount: amount,
    toAccountAmount: amount,
    payorId: null,
    providerId: null,
    // Its hash was for the saved side; the pair is now both sides, and the unique index is per account.
    dedupeHash: null,
  };
  await tx.update(transaction).set(values).where(eq(transaction.id, current.id));
  await tx.delete(allocationSuggestion).where(eq(allocationSuggestion.transactionId, current.id));
  await applyDeltas(tx, [...invertDeltas(deltasOf(current)), ...deltasOf({ ...current, ...values })]);
  return true;
}

// ── Placing saved transactions in a new budget (PL-03, D-150) ───────────────────────────────────────

// When a budget becomes active, the saved Confirmed income and expenses dated in its period go through the
// rule, like new ones. Only the allocation is set: these rows are already Confirmed, so their balances moved
// when they were saved and must not move again. Reversed pairs stay out (rule 12). Returns how many it placed.
export async function placeSavedTransactions(
  db: Database,
  userId: string,
  budgetId: string,
): Promise<number> {
  const [b] = await db
    .select({
      id: budget.id,
      name: budget.name,
      baseCurrency: budget.baseCurrency,
      startDate: budget.startDate,
      endDate: budget.endDate,
    })
    .from(budget)
    .where(and(eq(budget.id, budgetId), eq(budget.userId, userId), ne(budget.status, "draft")));
  if (!b) return 0;
  const covering = await withItems(db, b);
  if (covering.items.length === 0) return 0;
  const reversal = aliasedTable(transaction, "reversal");
  const rows = await db
    .select()
    .from(transaction)
    .where(
      and(
        eq(transaction.userId, userId),
        eq(transaction.status, "confirmed"),
        inArray(transaction.type, ["income", "expense"]),
        isNull(transaction.bucketId),
        isNull(transaction.reversalOfId),
        gte(transaction.date, b.startDate),
        lte(transaction.date, b.endDate),
        not(
          exists(
            db
              .select({ one: sql`1` })
              .from(reversal)
              .where(eq(reversal.reversalOfId, transaction.id)),
          ),
        ),
      ),
    )
    .orderBy(transaction.date, transaction.id);
  const labels = new Map<string, string | null>();
  let placed = 0;
  for (const row of rows) {
    const key = `${row.type}:${row.payorId ?? ""}:${row.providerId ?? ""}`;
    if (!labels.has(key)) labels.set(key, await counterpartyCategory(db, row));
    const outcome = applyRule({ ...row, counterpartyCategory: labels.get(key) ?? null }, covering.items);
    if (outcome.kind !== "allocate") continue;
    const placement = await priced(db, row, b.baseCurrency, outcome);
    if (!placement) continue;
    const done = await db.transaction(async (tx) => {
      const current = await lockedRow(tx, userId, row.id);
      if (!current || changed(row, current)) return false;
      await tx
        .update(transaction)
        .set(allocationSet(placement, "confirmed"))
        .where(eq(transaction.id, row.id));
      await tx.delete(allocationSuggestion).where(eq(allocationSuggestion.transactionId, row.id));
      await refreshReal(tx, [placement.bucketId]);
      return true;
    });
    if (done) placed += 1;
  }
  return placed;
}
