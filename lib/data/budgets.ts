import "server-only";
import { and, asc, count, eq, gte, inArray, lt, ne, or, sql, type SQL } from "drizzle-orm";
import type { Database } from "@/lib/data/db";
import {
  allocationSuggestion,
  bucket,
  budget,
  budgetItem,
  category,
  goal,
  payor,
  provider,
  transaction,
  type Budget,
} from "@/db/schema";
import { bucketFor, generateBuckets, type GeneratedBucket } from "@/lib/domain/buckets";
import {
  budgetListSpec,
  plannedTotals,
  type BudgetDetail,
  type BudgetListSpec,
  type BudgetSummary,
  type CategoryView,
  type ItemView,
} from "@/lib/domain/budgetModel";
import { effectiveStatus, moveItemRange, type CategoryKind } from "@/lib/domain/budgets";
import type { BudgetInput, CategoryInput, ItemInput } from "@/lib/domain/budgetForms";
import type { AssistedSchedule } from "@/lib/domain/assistedBudget";
import {
  detailMonthlyCents,
  lineAmount,
  lineSchedule,
  type TreeCategory,
  defaultClass,
  type TreeInput,
} from "@/lib/domain/budgetTree";
import type { IsoDate } from "@/lib/domain/dates";
import { clampPage, type ListQuery } from "@/lib/domain/listQuery";
import { isExclusionViolation } from "@/lib/data/errors";
import { lowerOf, orderFor, textSearch, type Page } from "@/lib/data/listing";

export type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
export type Db = Database | Tx;
type BudgetQuery = ListQuery<BudgetListSpec["sorts"][number], keyof BudgetListSpec["filters"]>;

export { budgetListSpec };

// ── Reading ──────────────────────────────────────────────────────────────────────────────────────────

const plannedIncome = sql<string>`coalesce(sum(${bucket.expectedAmount}) filter (where ${category.kind} = 'income'), 0)::text`;
const plannedExpense = sql<string>`coalesce(sum(${bucket.expectedAmount}) filter (where ${category.kind} = 'expense'), 0)::text`;
const itemCount = sql<number>`count(distinct ${budgetItem.id})::int`;

function listConditions(userId: string, query: BudgetQuery, today: IsoDate): SQL | undefined {
  const { status, currency } = query.filters;
  // "Closed" includes active budgets past their end date (spec § 6.1); "Active" excludes them.
  const statusCondition =
    status === "active"
      ? and(eq(budget.status, "active"), gte(budget.endDate, today))
      : status === "closed"
        ? or(eq(budget.status, "closed"), and(eq(budget.status, "active"), lt(budget.endDate, today)))
        : status === "draft"
          ? eq(budget.status, "draft")
          : undefined;
  return and(
    eq(budget.userId, userId),
    statusCondition,
    textSearch(query.q, [budget.name]),
    currency ? eq(budget.baseCurrency, currency) : undefined,
  );
}

const sortColumns = { start: budget.startDate, name: lowerOf(budget.name), created: budget.createdAt };

function summary(
  row: Budget,
  savingsTarget: string | null,
  totals: { income: string; expense: string; items: number },
): BudgetSummary {
  return {
    id: row.id,
    name: row.name,
    baseCurrency: row.baseCurrency,
    startDate: row.startDate,
    endDate: row.endDate,
    status: row.status,
    mode: row.mode,
    savingsTarget: savingsTarget ?? "0",
    plannedIncome: totals.income,
    plannedExpense: totals.expense,
    itemCount: totals.items,
    createdAt: row.createdAt,
  };
}

// S-09 + F-12: one page of the user's budgets with their planned totals.
export async function listBudgets(
  db: Database,
  userId: string,
  query: BudgetQuery,
  today: IsoDate,
): Promise<Page<BudgetSummary>> {
  const where = listConditions(userId, query, today);
  const [counted] = await db.select({ total: count() }).from(budget).where(where);
  const total = counted?.total ?? 0;
  const page = clampPage(query.page, total, query.size);
  const rows = await db
    .select({
      budget,
      savingsTarget: goal.savingsTarget,
      income: plannedIncome,
      expense: plannedExpense,
      items: itemCount,
    })
    .from(budget)
    .leftJoin(goal, eq(goal.budgetId, budget.id))
    .leftJoin(category, eq(category.budgetId, budget.id))
    .leftJoin(budgetItem, eq(budgetItem.categoryId, category.id))
    .leftJoin(bucket, eq(bucket.itemId, budgetItem.id))
    .where(where)
    .groupBy(budget.id, goal.budgetId)
    .orderBy(...orderFor(sortColumns[query.sort], query.dir, budget.id))
    .limit(query.size)
    .offset((page - 1) * query.size);
  return {
    rows: rows.map((r) =>
      summary(r.budget, r.savingsTarget, { income: r.income, expense: r.expense, items: r.items }),
    ),
    total,
    page,
  };
}

export async function countBudgets(db: Database, userId: string): Promise<number> {
  const [counted] = await db.select({ total: count() }).from(budget).where(eq(budget.userId, userId));
  return counted?.total ?? 0;
}

async function ownedBudget(db: Db, userId: string, id: string): Promise<Budget | null> {
  const [row] = await db
    .select()
    .from(budget)
    .where(and(eq(budget.id, id), eq(budget.userId, userId)));
  return row ?? null;
}

// S-11: the budget with its goal, categories, items (with their payor/provider) and buckets.
export async function getBudget(db: Database, userId: string, id: string): Promise<BudgetDetail | null> {
  const row = await ownedBudget(db, userId, id);
  if (!row) return null;
  const [goalRow] = await db.select().from(goal).where(eq(goal.budgetId, id));
  const categories = await db
    .select()
    .from(category)
    .where(eq(category.budgetId, id))
    .orderBy(asc(category.createdAt), asc(category.id));
  const categoryIds = categories.map((c) => c.id);
  const items = categoryIds.length
    ? await db
        .select({
          item: budgetItem,
          payorName: payor.name,
          payorDomain: payor.domain,
          providerName: provider.name,
          providerDomain: provider.domain,
        })
        .from(budgetItem)
        .leftJoin(payor, eq(payor.id, budgetItem.payorId))
        .leftJoin(provider, eq(provider.id, budgetItem.providerId))
        .where(inArray(budgetItem.categoryId, categoryIds))
        .orderBy(asc(budgetItem.createdAt), asc(budgetItem.id))
    : [];
  const itemIds = items.map((i) => i.item.id);
  const buckets = itemIds.length
    ? await db.select().from(bucket).where(inArray(bucket.itemId, itemIds)).orderBy(asc(bucket.periodStart))
    : [];

  const views: CategoryView[] = categories.map((c) => ({
    id: c.id,
    name: c.name,
    kind: c.kind,
    needsWantsSavings: c.needsWantsSavings,
    monthlyAmount: c.monthlyAmount,
    items: items
      .filter((i) => i.item.categoryId === c.id)
      .map(({ item, payorName, payorDomain, providerName, providerDomain }): ItemView => {
        const name = payorName ?? providerName;
        return {
          id: item.id,
          categoryId: item.categoryId,
          name: item.name,
          frequency: item.frequency,
          amount: item.amount,
          expectedDate: item.expectedDate,
          weekday: item.weekday,
          dayOfMonth: item.dayOfMonth,
          month: item.month,
          intervalN: item.intervalN,
          intervalUnit: item.intervalUnit,
          startDate: item.startDate,
          endDate: item.endDate,
          payorId: item.payorId,
          providerId: item.providerId,
          counterparty: name ? { name, domain: payorDomain ?? providerDomain ?? null } : null,
          isCategoryLine: item.isCategoryLine,
          buckets: buckets
            .filter((b) => b.itemId === item.id)
            .map((b) => ({
              id: b.id,
              periodStart: b.periodStart,
              periodEnd: b.periodEnd,
              expectedAmount: b.expectedAmount,
              expectedDate: b.expectedDate,
              realAmount: b.realAmount,
              realDate: b.realDate,
            })),
        };
      }),
  }));
  const totals = plannedTotals(views);
  return {
    ...summary(row, goalRow?.savingsTarget ?? null, {
      income: totals.income,
      expense: totals.expense,
      items: items.length,
    }),
    minIncome: goalRow?.minIncome ?? null,
    maxExpense: goalRow?.maxExpense ?? null,
    categories: views,
    rationale: (row.rationale as BudgetDetail["rationale"]) ?? null,
  };
}

// ── Buckets and allocations ──────────────────────────────────────────────────────────────────────────

// Spec rule 14 / AC-13.15: transactions in these buckets go back to Confirmed, unallocated.
async function unallocate(db: Db, bucketIds: string[]): Promise<number> {
  if (bucketIds.length === 0) return 0;
  const rows = await db
    .update(transaction)
    .set({ status: "confirmed", bucketId: null, fxRate: null, baseAmount: null })
    .where(inArray(transaction.bucketId, bucketIds))
    .returning({ id: transaction.id });
  return rows.length;
}

async function bucketIdsWhere(db: Db, where: SQL): Promise<string[]> {
  const rows = await db
    .select({ id: bucket.id })
    .from(bucket)
    .innerJoin(budgetItem, eq(budgetItem.id, bucket.itemId))
    .innerJoin(category, eq(category.id, budgetItem.categoryId))
    .where(where);
  return rows.map((r) => r.id);
}

// AC-13.13 / rule 13: real amount = sum of allocated base amounts (reversals count negative); real date
// = the latest allocated transaction.
export async function refreshReal(db: Db, bucketIds: string[]): Promise<void> {
  if (bucketIds.length === 0) return;
  // Lock first, in its own statement: the sum below then sees what a concurrent writer just committed.
  // NO KEY UPDATE, because a full lock would deadlock with the foreign-key locks that new transactions hold.
  await db
    .select({ id: bucket.id })
    .from(bucket)
    .where(inArray(bucket.id, bucketIds))
    .orderBy(bucket.id)
    .for("no key update");
  await db.execute(sql`
    update ${bucket} b set
      real_amount = coalesce(t.total, 0),
      real_date = t.latest
    from (
      select bk.id,
        sum(case when tx.reversal_of_id is null then 1 else -1 end * coalesce(tx.base_amount, tx.amount)) as total,
        -- The real date is the latest payment that still stands: a reversed one and its reversal don't count.
        max(tx.date) filter (
          where tx.reversal_of_id is null
            and not exists (select 1 from ${transaction} r where r.reversal_of_id = tx.id)
        ) as latest
      from ${bucket} bk
      left join ${transaction} tx on tx.bucket_id = bk.id and tx.status = 'allocated'
      where bk.id in (${sql.join(
        bucketIds.map((id) => sql`${id}::uuid`),
        sql`, `,
      )})
      group by bk.id
    ) t
    where b.id = t.id`);
}

type ScheduleRow = Pick<
  ItemInput,
  | "frequency"
  | "amount"
  | "startDate"
  | "endDate"
  | "expectedDate"
  | "weekday"
  | "dayOfMonth"
  | "month"
  | "intervalN"
  | "intervalUnit"
>;

// AC-13.14: rebuild an item's buckets; each allocated transaction moves to the new bucket holding its
// date, and the ones outside every new bucket become unallocated. Returns how many did.
async function regenerate(tx: Tx, itemId: string, schedule: ScheduleRow): Promise<number> {
  const old = await tx.select({ id: bucket.id }).from(bucket).where(eq(bucket.itemId, itemId));
  const oldIds = old.map((b) => b.id);
  const moved = oldIds.length
    ? await tx
        .select({
          id: transaction.id,
          date: transaction.date,
          reversalOfId: transaction.reversalOfId,
          fxRate: transaction.fxRate,
          baseAmount: transaction.baseAmount,
        })
        .from(transaction)
        .where(inArray(transaction.bucketId, oldIds))
    : [];
  // D-097: a reversal stays with its original, so it follows the original's date.
  const dateById = new Map(moved.map((t) => [t.id, t.date]));
  await unallocate(tx, oldIds);
  if (oldIds.length) await tx.delete(bucket).where(inArray(bucket.id, oldIds));

  const generated: GeneratedBucket[] = generateBuckets(schedule);
  const inserted = generated.length
    ? await tx
        .insert(bucket)
        .values(generated.map((b) => ({ itemId, ...b })))
        .returning({ id: bucket.id, periodStart: bucket.periodStart, periodEnd: bucket.periodEnd })
    : [];
  let dropped = 0;
  for (const t of moved) {
    const target = bucketFor(inserted, (t.reversalOfId && dateById.get(t.reversalOfId)) || t.date);
    if (!target) {
      dropped += 1;
      continue;
    }
    await tx
      .update(transaction)
      // The stored rate and base amount stay (D-027): the date and currencies didn't change.
      .set({ status: "allocated", bucketId: target.id, fxRate: t.fxRate, baseAmount: t.baseAmount })
      .where(eq(transaction.id, t.id));
  }
  await refreshReal(
    tx,
    inserted.map((b) => b.id),
  );
  return dropped;
}

// ── The category's monthly line (D-148) ──────────────────────────────────────────────────────────────

// Keeps a category's own line in step with its typed amount and its details: the line holds what the details
// leave (0 when they use it all). With no typed amount the category is just its details, so the line goes.
// Returns how many transactions became unallocated.
export async function syncCategoryLine(tx: Tx, categoryId: string): Promise<number> {
  const [row] = await tx
    .select({ category, startDate: budget.startDate, endDate: budget.endDate })
    .from(category)
    .innerJoin(budget, eq(budget.id, category.budgetId))
    .where(eq(category.id, categoryId));
  if (!row) return 0;
  const items = await tx.select().from(budgetItem).where(eq(budgetItem.categoryId, categoryId));
  const line = items.find((i) => i.isCategoryLine);
  if (row.category.monthlyAmount === null) {
    if (!line) return 0;
    const dropped = await unallocate(tx, await bucketIdsWhere(tx, eq(budgetItem.id, line.id)));
    await tx.delete(budgetItem).where(eq(budgetItem.id, line.id));
    return dropped;
  }
  const details = items.filter((i) => !i.isCategoryLine);
  const amount = lineAmount(
    row.category.monthlyAmount,
    detailMonthlyCents(details, row.startDate, row.endDate),
  );
  const schedule = lineSchedule(row.startDate, row.endDate, amount);
  if (line) {
    const same =
      Number(line.amount) === Number(amount) &&
      line.startDate === row.startDate &&
      line.endDate === row.endDate &&
      line.dayOfMonth === schedule.dayOfMonth &&
      line.frequency === "monthly";
    if (same && line.name === row.category.name) return 0;
    await tx
      .update(budgetItem)
      .set({ ...schedule, name: row.category.name })
      .where(eq(budgetItem.id, line.id));
    return same ? 0 : regenerate(tx, line.id, schedule);
  }
  const [created] = await tx
    .insert(budgetItem)
    .values({ categoryId, name: row.category.name, ...schedule, isCategoryLine: true })
    .returning({ id: budgetItem.id });
  return regenerate(tx, created!.id, schedule);
}

async function insertTreeCategory(tx: Tx, budgetId: string, entry: TreeCategory): Promise<string> {
  const [c] = await tx
    .insert(category)
    // clock_timestamp, not now(): categories made in one transaction keep the order they were added in.
    .values({
      budgetId,
      name: entry.name,
      kind: entry.kind,
      monthlyAmount: entry.monthly,
      needsWantsSavings: defaultClass(entry.kind, entry.name),
      createdAt: sql`clock_timestamp()`,
    })
    .returning({ id: category.id });
  if (!c) throw new Error("[data/insertTreeCategory] insert returned no row");
  await syncCategoryLine(tx, c.id);
  return c.id;
}

// ── Budgets ──────────────────────────────────────────────────────────────────────────────────────────

export type SaveBudgetResult =
  | { kind: "saved"; id: string; unallocated: number }
  | { kind: "overlap"; name: string }
  | { kind: "item_outside"; name: string }
  | { kind: "currency_locked" }
  | { kind: "closed" }
  | { kind: "not_found" };

// AC-13.5: the user's other non-draft budget sharing at least one day with this period.
async function overlapping(
  db: Db,
  userId: string,
  start: IsoDate,
  end: IsoDate,
  exceptId?: string,
): Promise<string | null> {
  const [row] = await db
    .select({ name: budget.name })
    .from(budget)
    .where(
      and(
        eq(budget.userId, userId),
        ne(budget.status, "draft"),
        sql`${budget.startDate} <= ${end} and ${budget.endDate} >= ${start}`,
        exceptId ? ne(budget.id, exceptId) : undefined,
      ),
    )
    .limit(1);
  return row?.name ?? null;
}

async function withOverlapGuard(
  db: Database,
  userId: string,
  input: BudgetInput,
  exceptId: string | undefined,
  write: () => Promise<SaveBudgetResult>,
): Promise<SaveBudgetResult> {
  const clash = await overlapping(db, userId, input.startDate, input.endDate, exceptId);
  if (clash) return { kind: "overlap", name: clash };
  try {
    return await write();
  } catch (error) {
    // Two saves racing: the EXCLUDE constraint still refuses; name the budget it clashed with.
    if (!isExclusionViolation(error)) throw error;
    return {
      kind: "overlap",
      name: (await overlapping(db, userId, input.startDate, input.endDate, exceptId)) ?? "another budget",
    };
  }
}

// F-14: a line the user kept from the Assisted suggestion, already checked for ownership of the entity.
export type AssistedItemInput = {
  kind: "income" | "expense";
  category: string;
  // Automatic (AG-01) sets the 50/30/20 group; Assisted leaves it for the user.
  needsWantsSavings?: "needs" | "wants" | "savings" | null;
  name: string;
  payorId: string | null;
  providerId: string | null;
  amount: string;
  schedule: AssistedSchedule;
};

// AC-15.1 / D-116: an Automatic budget is saved as a Draft with the Budget Builder's summary and a
// rationale per category (keyed `${kind}:${category name}` here, stored by category id).
export type AutomaticDraftInput = { summary: string; rationales: Record<string, string> };

export async function createBudget(
  db: Database,
  userId: string,
  input: BudgetInput,
  assisted: AssistedItemInput[] = [],
  draft?: AutomaticDraftInput,
  // D-149: the categories a tree budget starts with ("From my history" or the starter set).
  tree: TreeCategory[] = [],
  mode?: "manual" | "assisted",
): Promise<SaveBudgetResult> {
  // A Draft never overlaps (the EXCLUDE constraint ignores drafts); the check runs at Approve.
  const guard = draft
    ? (write: () => Promise<SaveBudgetResult>) => write()
    : (write: () => Promise<SaveBudgetResult>) => withOverlapGuard(db, userId, input, undefined, write);
  return guard(() =>
    db.transaction(async (tx) => {
      const [row] = await tx
        .insert(budget)
        .values({
          userId,
          name: input.name,
          baseCurrency: input.baseCurrency,
          startDate: input.startDate,
          endDate: input.endDate,
          mode: draft ? "automatic" : (mode ?? (assisted.length ? "assisted" : "manual")),
          status: draft ? "draft" : "active",
        })
        .returning({ id: budget.id });
      if (!row) throw new Error("[data/createBudget] insert returned no row");
      await tx.insert(goal).values({
        budgetId: row.id,
        savingsTarget: input.savingsTarget,
        minIncome: input.minIncome,
        maxExpense: input.maxExpense,
      });
      // AC-14.1: one category per kind and entity category, one item per line.
      const categoryIds = new Map<string, string>();
      for (const line of assisted) {
        const key = `${line.kind}:${line.category}`;
        let categoryId = categoryIds.get(key);
        if (!categoryId) {
          const [c] = await tx
            .insert(category)
            .values({
              budgetId: row.id,
              name: line.category,
              kind: line.kind,
              needsWantsSavings: line.needsWantsSavings ?? null,
            })
            .returning({ id: category.id });
          categoryId = c!.id;
          categoryIds.set(key, categoryId);
        }
        const schedule = {
          ...line.schedule,
          amount: line.amount,
          startDate: input.startDate,
          endDate: input.endDate,
          intervalN: null,
          intervalUnit: null,
        };
        const [item] = await tx
          .insert(budgetItem)
          .values({
            categoryId,
            name: line.name,
            ...schedule,
            payorId: line.payorId,
            providerId: line.providerId,
          })
          .returning({ id: budgetItem.id });
        await regenerate(tx, item!.id, schedule);
      }
      for (const entry of tree) await insertTreeCategory(tx, row.id, entry);
      if (draft) {
        const categories: Record<string, string> = {};
        for (const [key, id] of categoryIds) {
          const text = draft.rationales[key];
          if (text) categories[id] = text;
        }
        await tx
          .update(budget)
          .set({ rationale: { summary: draft.summary, categories } })
          .where(eq(budget.id, row.id));
      }
      return { kind: "saved" as const, id: row.id, unallocated: 0 };
    }),
  );
}

// AC-13.14 / D-032 / D-090: new dates move or clip the items and rebuild their buckets.
export async function updateBudget(
  db: Database,
  userId: string,
  id: string,
  input: BudgetInput,
  today: IsoDate,
): Promise<SaveBudgetResult> {
  const existing = await ownedBudget(db, userId, id);
  if (!existing) return { kind: "not_found" };
  if (effectiveStatus(existing.status, existing.endDate, today) === "closed") return { kind: "closed" };
  const datesChanged = existing.startDate !== input.startDate || existing.endDate !== input.endDate;
  const items = datesChanged
    ? await db
        .select({ item: budgetItem })
        .from(budgetItem)
        .innerJoin(category, eq(category.id, budgetItem.categoryId))
        .where(eq(category.budgetId, id))
    : [];
  const moves = items.map(({ item }) => ({
    item,
    range: moveItemRange(
      { start: item.startDate, end: item.endDate },
      { start: existing.startDate, end: existing.endDate },
      { start: input.startDate, end: input.endDate },
    ),
  }));
  const outside = moves.find((m) => m.range === null);
  if (outside) return { kind: "item_outside", name: outside.item.name };
  // D-098: stored base amounts are in the budget's currency, so it can't change under them.
  if (existing.baseCurrency !== input.baseCurrency) {
    const ids = await bucketIdsWhere(db, eq(category.budgetId, id));
    const [allocated] = ids.length
      ? await db
          .select({ n: count() })
          .from(transaction)
          .where(and(inArray(transaction.bucketId, ids), eq(transaction.status, "allocated")))
      : [{ n: 0 }];
    if ((allocated?.n ?? 0) > 0) return { kind: "currency_locked" };
  }

  return withOverlapGuard(db, userId, input, id, () =>
    db.transaction(async (tx) => {
      await tx
        .update(budget)
        .set({
          name: input.name,
          baseCurrency: input.baseCurrency,
          startDate: input.startDate,
          endDate: input.endDate,
        })
        .where(and(eq(budget.id, id), eq(budget.userId, userId)));
      await tx
        .insert(goal)
        .values({
          budgetId: id,
          savingsTarget: input.savingsTarget,
          minIncome: input.minIncome,
          maxExpense: input.maxExpense,
        })
        .onConflictDoUpdate({
          target: goal.budgetId,
          set: {
            savingsTarget: input.savingsTarget,
            minIncome: input.minIncome,
            maxExpense: input.maxExpense,
          },
        });
      let unallocated = 0;
      for (const { item, range } of moves) {
        if (!range) continue;
        const changed = range.start !== item.startDate || range.end !== item.endDate;
        if (!changed) continue;
        await tx
          .update(budgetItem)
          .set({ startDate: range.start, endDate: range.end })
          .where(eq(budgetItem.id, item.id));
        unallocated += await regenerate(tx, item.id, { ...item, startDate: range.start, endDate: range.end });
      }
      // D-148: the months changed, so each category's line is worked out again.
      if (datesChanged) {
        const tree = await tx
          .select({ id: category.id })
          .from(category)
          .where(and(eq(category.budgetId, id), sql`${category.monthlyAmount} is not null`));
        for (const c of tree) unallocated += await syncCategoryLine(tx, c.id);
      }
      return { kind: "saved" as const, id, unallocated };
    }),
  );
}

// AC-13.15: the budget goes; its transactions stay, Confirmed and unallocated. Returns how many.
export async function deleteBudget(db: Database, userId: string, id: string): Promise<number | null> {
  const existing = await ownedBudget(db, userId, id);
  if (!existing) return null;
  return db.transaction(async (tx) => {
    const unallocated = await unallocate(tx, await bucketIdsWhere(tx, eq(category.budgetId, id)));
    await tx.delete(budget).where(and(eq(budget.id, id), eq(budget.userId, userId)));
    return unallocated;
  });
}

// AC-15.2 / D-116: Approve makes a Draft active, after the same overlap check as any budget.
export async function approveDraft(
  db: Database,
  userId: string,
  id: string,
): Promise<{ kind: "approved" } | { kind: "overlap"; name: string } | { kind: "not_found" }> {
  const row = await ownedBudget(db, userId, id);
  if (!row || row.status !== "draft") return { kind: "not_found" };
  const clash = await overlapping(db, userId, row.startDate, row.endDate, id);
  if (clash) return { kind: "overlap", name: clash };
  try {
    const updated = await db
      .update(budget)
      .set({ status: "active" })
      .where(and(eq(budget.id, id), eq(budget.userId, userId), eq(budget.status, "draft")))
      .returning({ id: budget.id });
    return updated.length ? { kind: "approved" } : { kind: "not_found" };
  } catch (error) {
    if (!isExclusionViolation(error)) throw error;
    return {
      kind: "overlap",
      name: (await overlapping(db, userId, row.startDate, row.endDate, id)) ?? "another budget",
    };
  }
}

// ── Categories ───────────────────────────────────────────────────────────────────────────────────────

export type EditResult<T = undefined> =
  | { kind: "ok"; value: T; unallocated: number }
  | { kind: "closed" }
  | { kind: "not_found" }
  | { kind: "invalid"; field: string; message: string };

async function editableBudget(
  db: Db,
  userId: string,
  id: string,
  today: IsoDate,
): Promise<Budget | "closed" | null> {
  const row = await ownedBudget(db, userId, id);
  if (!row) return null;
  return effectiveStatus(row.status, row.endDate, today) === "closed" ? "closed" : row;
}

export async function addCategory(
  db: Database,
  userId: string,
  budgetId: string,
  input: CategoryInput,
  today: IsoDate,
): Promise<EditResult<string>> {
  const owner = await editableBudget(db, userId, budgetId, today);
  if (!owner) return { kind: "not_found" };
  if (owner === "closed") return { kind: "closed" };
  const [row] = await db
    .insert(category)
    .values({ budgetId, ...input })
    .returning({ id: category.id });
  if (!row) throw new Error("[data/addCategory] insert returned no row");
  return { kind: "ok", value: row.id, unallocated: 0 };
}

// The category with its budget, if both belong to the user.
async function ownedCategory(db: Db, userId: string, id: string) {
  const [row] = await db
    .select({ category, budget })
    .from(category)
    .innerJoin(budget, eq(budget.id, category.budgetId))
    .where(and(eq(category.id, id), eq(budget.userId, userId)));
  return row ?? null;
}

export async function deleteCategory(
  db: Database,
  userId: string,
  id: string,
  today: IsoDate,
): Promise<EditResult> {
  const owned = await ownedCategory(db, userId, id);
  if (!owned) return { kind: "not_found" };
  if (effectiveStatus(owned.budget.status, owned.budget.endDate, today) === "closed")
    return { kind: "closed" };
  return db.transaction(async (tx) => {
    const unallocated = await unallocate(tx, await bucketIdsWhere(tx, eq(category.id, id)));
    await tx.delete(category).where(eq(category.id, id));
    return { kind: "ok" as const, value: undefined, unallocated };
  });
}

// ── Items ────────────────────────────────────────────────────────────────────────────────────────────

// The item's payor (income) or provider (expense) must be the user's own.
async function counterpartyLinks(
  db: Db,
  userId: string,
  kind: CategoryKind,
  counterpartyId: string | null,
): Promise<{ payorId: string | null; providerId: string | null } | "invalid"> {
  if (!counterpartyId) return { payorId: null, providerId: null };
  const table = kind === "income" ? payor : provider;
  const [row] = await db
    .select({ id: table.id })
    .from(table)
    .where(and(eq(table.id, counterpartyId), eq(table.userId, userId)));
  if (!row) return "invalid";
  return kind === "income" ? { payorId: row.id, providerId: null } : { payorId: null, providerId: row.id };
}

// The schedule fields only (what generateBuckets reads), without name, category or counterparty.
function scheduleOf(input: ItemInput) {
  const {
    frequency,
    amount,
    startDate,
    endDate,
    expectedDate,
    weekday,
    dayOfMonth,
    month,
    intervalN,
    intervalUnit,
  } = input;
  return {
    frequency,
    amount,
    startDate,
    endDate,
    expectedDate,
    weekday,
    dayOfMonth,
    month,
    intervalN,
    intervalUnit,
  };
}

export async function saveItem(
  db: Database,
  userId: string,
  budgetId: string,
  itemId: string | null,
  input: ItemInput,
  today: IsoDate,
): Promise<EditResult<string>> {
  const owner = await editableBudget(db, userId, budgetId, today);
  if (!owner) return { kind: "not_found" };
  if (owner === "closed") return { kind: "closed" };
  const target = await ownedCategory(db, userId, input.categoryId);
  if (!target || target.budget.id !== budgetId) {
    return { kind: "invalid", field: "categoryId", message: "Choose a category" };
  }
  const links = await counterpartyLinks(db, userId, target.category.kind, input.counterpartyId);
  if (links === "invalid") {
    return {
      kind: "invalid",
      field: "counterpartyId",
      message:
        target.category.kind === "income" ? "Choose one of your payors" : "Choose one of your providers",
    };
  }
  let previousCategory: string | null = null;
  if (itemId) {
    const [existing] = await db
      .select({
        id: budgetItem.id,
        categoryId: budgetItem.categoryId,
        isCategoryLine: budgetItem.isCategoryLine,
      })
      .from(budgetItem)
      .innerJoin(category, eq(category.id, budgetItem.categoryId))
      .where(and(eq(budgetItem.id, itemId), eq(category.budgetId, budgetId)));
    // D-148: the category's own line follows its amount; it isn't edited as a detail.
    if (!existing || existing.isCategoryLine) return { kind: "not_found" };
    previousCategory = existing.categoryId;
  }
  const values = { name: input.name, categoryId: input.categoryId, ...scheduleOf(input), ...links };
  return db.transaction(async (tx) => {
    let id = itemId;
    if (id) {
      await tx.update(budgetItem).set(values).where(eq(budgetItem.id, id));
    } else {
      const [row] = await tx.insert(budgetItem).values(values).returning({ id: budgetItem.id });
      if (!row) throw new Error("[data/saveItem] insert returned no row");
      id = row.id;
    }
    let unallocated = await regenerate(tx, id, scheduleOf(input));
    // D-148: details are part of the category's amount, so its line takes what they leave.
    unallocated += await syncCategoryLine(tx, input.categoryId);
    if (previousCategory && previousCategory !== input.categoryId)
      unallocated += await syncCategoryLine(tx, previousCategory);
    // AC-18.3 / D-113: the budget's items changed, so its suggestions may be stale.
    await tx.delete(allocationSuggestion).where(eq(allocationSuggestion.budgetId, budgetId));
    return { kind: "ok" as const, value: id, unallocated };
  });
}

export async function deleteItem(
  db: Database,
  userId: string,
  budgetId: string,
  itemId: string,
  today: IsoDate,
): Promise<EditResult> {
  const owner = await editableBudget(db, userId, budgetId, today);
  if (!owner) return { kind: "not_found" };
  if (owner === "closed") return { kind: "closed" };
  const [existing] = await db
    .select({
      id: budgetItem.id,
      categoryId: budgetItem.categoryId,
      isCategoryLine: budgetItem.isCategoryLine,
    })
    .from(budgetItem)
    .innerJoin(category, eq(category.id, budgetItem.categoryId))
    .where(and(eq(budgetItem.id, itemId), eq(category.budgetId, budgetId)));
  if (!existing || existing.isCategoryLine) return { kind: "not_found" };
  return db.transaction(async (tx) => {
    let unallocated = await unallocate(tx, await bucketIdsWhere(tx, eq(budgetItem.id, itemId)));
    await tx.delete(budgetItem).where(eq(budgetItem.id, itemId));
    unallocated += await syncCategoryLine(tx, existing.categoryId);
    await tx.delete(allocationSuggestion).where(eq(allocationSuggestion.budgetId, budgetId));
    return { kind: "ok" as const, value: undefined, unallocated };
  });
}

// ── The tree (S-11 "Plan", D-148) ────────────────────────────────────────────────────────────────────

// Saves the monthly amount of each category and adds new ones; each category's line follows. Returns how
// many transactions became unallocated (a line that went).
export async function saveTree(
  db: Database,
  userId: string,
  budgetId: string,
  input: TreeInput,
  today: IsoDate,
): Promise<EditResult<number>> {
  const owner = await editableBudget(db, userId, budgetId, today);
  if (!owner) return { kind: "not_found" };
  if (owner === "closed") return { kind: "closed" };
  const own = await db
    .select({ id: category.id, monthlyAmount: category.monthlyAmount })
    .from(category)
    .where(eq(category.budgetId, budgetId));
  const current = new Map(own.map((c) => [c.id, c.monthlyAmount]));
  return db.transaction(async (tx) => {
    let unallocated = 0;
    for (const { categoryId, monthly } of input.amounts) {
      if (!current.has(categoryId)) continue;
      const before = current.get(categoryId) ?? null;
      if ((before === null ? null : Number(before)) === (monthly === null ? null : Number(monthly))) continue;
      await tx.update(category).set({ monthlyAmount: monthly }).where(eq(category.id, categoryId));
      unallocated += await syncCategoryLine(tx, categoryId);
    }
    for (const entry of input.added) await insertTreeCategory(tx, budgetId, entry);
    await tx.delete(allocationSuggestion).where(eq(allocationSuggestion.budgetId, budgetId));
    return { kind: "ok" as const, value: unallocated, unallocated };
  });
}
