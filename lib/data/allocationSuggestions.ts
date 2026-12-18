import "server-only";
import { and, count, eq, inArray, ne, or, sql } from "drizzle-orm";
import type { Database } from "@/lib/data/db";
import {
  allocationSuggestion,
  bucket,
  budget,
  budgetItem,
  category,
  payor,
  provider,
  transaction,
} from "@/db/schema";
import { needsReviewSql } from "@/lib/data/transactions";
import type { AllocationSuggestion } from "@/lib/domain/agentViews";
import type { IsoDate } from "@/lib/domain/dates";
import {
  historyKey,
  type AllocationHistory,
  type ReviewTransaction,
  type SuggestItem,
  type SuggestOutcome,
} from "@/lib/domain/suggestions";

// The user's Needs-review transactions among `ids` (owner-scoped; anything else is ignored).
export async function reviewTransactions(
  db: Database,
  userId: string,
  ids: string[],
): Promise<ReviewTransaction[]> {
  if (ids.length === 0) return [];
  const rows = await db
    .select({
      id: transaction.id,
      type: transaction.type,
      date: transaction.date,
      amount: transaction.amount,
      currency: transaction.currency,
      description: transaction.description,
      payorId: transaction.payorId,
      providerId: transaction.providerId,
      payorName: payor.name,
      providerName: provider.name,
    })
    .from(transaction)
    .leftJoin(payor, eq(payor.id, transaction.payorId))
    .leftJoin(provider, eq(provider.id, transaction.providerId))
    .where(and(eq(transaction.userId, userId), inArray(transaction.id, ids), needsReviewSql));
  return rows.map((r) => ({
    id: r.id,
    type: r.type as "income" | "expense",
    date: r.date,
    amount: r.amount,
    currency: r.currency,
    description: r.description ?? "",
    payorId: r.payorId,
    providerId: r.providerId,
    counterparty: r.payorName ?? r.providerName ?? null,
  }));
}

export type SuggestBudget = { id: string; baseCurrency: string; startDate: IsoDate; endDate: IsoDate };

export async function suggestBudgets(db: Database, userId: string): Promise<SuggestBudget[]> {
  return db
    .select({
      id: budget.id,
      baseCurrency: budget.baseCurrency,
      startDate: budget.startDate,
      endDate: budget.endDate,
    })
    .from(budget)
    .where(and(eq(budget.userId, userId), ne(budget.status, "draft")));
}

export async function suggestItems(db: Database, budgetId: string): Promise<SuggestItem[]> {
  const items = await db
    .select({
      id: budgetItem.id,
      name: budgetItem.name,
      category: category.name,
      kind: category.kind,
      amount: budgetItem.amount,
      frequency: budgetItem.frequency,
      payorId: budgetItem.payorId,
      providerId: budgetItem.providerId,
    })
    .from(budgetItem)
    .innerJoin(category, eq(category.id, budgetItem.categoryId))
    .where(eq(category.budgetId, budgetId));
  if (items.length === 0) return [];
  const buckets = await db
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
    );
  return items.map((i) => ({ ...i, buckets: buckets.filter((b) => b.itemId === i.id) }));
}

// Where these payors' and providers' money went before, by item name across the user's budgets.
export async function allocationHistory(
  db: Database,
  userId: string,
  counterpartyIds: string[],
): Promise<AllocationHistory> {
  const history: AllocationHistory = new Map();
  if (counterpartyIds.length === 0) return history;
  const counterparty = sql<string>`coalesce(${transaction.payorId}, ${transaction.providerId})`;
  const rows = await db
    .select({ counterparty, item: budgetItem.name, n: count() })
    .from(transaction)
    .innerJoin(bucket, eq(bucket.id, transaction.bucketId))
    .innerJoin(budgetItem, eq(budgetItem.id, bucket.itemId))
    .where(
      and(
        eq(transaction.userId, userId),
        eq(transaction.status, "allocated"),
        or(inArray(transaction.payorId, counterpartyIds), inArray(transaction.providerId, counterpartyIds)),
      ),
    )
    .groupBy(counterparty, budgetItem.name);
  for (const r of rows)
    history.set(
      historyKey(r.counterparty, r.item),
      (history.get(historyKey(r.counterparty, r.item)) ?? 0) + r.n,
    );
  return history;
}

export async function suggestedIds(db: Database, userId: string, ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const rows = await db
    .select({ id: allocationSuggestion.transactionId })
    .from(allocationSuggestion)
    .where(and(eq(allocationSuggestion.userId, userId), inArray(allocationSuggestion.transactionId, ids)));
  return new Set(rows.map((r) => r.id));
}

export async function saveSuggestions(
  db: Database,
  userId: string,
  outcomes: (SuggestOutcome & { budgetId: string })[],
): Promise<void> {
  if (outcomes.length === 0) return;
  await db
    .insert(allocationSuggestion)
    .values(
      outcomes.map((o) => ({
        transactionId: o.transactionId,
        userId,
        budgetId: o.budgetId,
        status: o.status,
        itemId: o.status === "ready" ? o.itemId : null,
        bucketId: o.status === "ready" ? o.bucketId : null,
        reason: o.status === "ready" ? o.reason : null,
      })),
    )
    .onConflictDoNothing();
}

// What the Needs-review rows show: ready (with item, bucket and payee), none or skipped.
export async function suggestionViews(
  db: Database,
  userId: string,
  ids: string[],
): Promise<Map<string, AllocationSuggestion>> {
  const views = new Map<string, AllocationSuggestion>();
  if (ids.length === 0) return views;
  const rows = await db
    .select({
      transactionId: allocationSuggestion.transactionId,
      status: allocationSuggestion.status,
      reason: allocationSuggestion.reason,
      itemId: budgetItem.id,
      item: budgetItem.name,
      category: category.name,
      periodStart: bucket.periodStart,
      periodEnd: bucket.periodEnd,
      payorName: payor.name,
      payorDomain: payor.domain,
      providerName: provider.name,
      providerDomain: provider.domain,
    })
    .from(allocationSuggestion)
    .leftJoin(budgetItem, eq(budgetItem.id, allocationSuggestion.itemId))
    .leftJoin(category, eq(category.id, budgetItem.categoryId))
    .leftJoin(bucket, eq(bucket.id, allocationSuggestion.bucketId))
    .leftJoin(payor, eq(payor.id, budgetItem.payorId))
    .leftJoin(provider, eq(provider.id, budgetItem.providerId))
    .where(and(eq(allocationSuggestion.userId, userId), inArray(allocationSuggestion.transactionId, ids)));
  for (const r of rows) {
    if (r.status === "ready" && r.itemId && r.item && r.category && r.periodStart && r.periodEnd) {
      const name = r.payorName ?? r.providerName;
      views.set(r.transactionId, {
        state: "ready",
        itemId: r.itemId,
        item: r.item,
        category: r.category,
        counterparty: name ? { name, domain: r.payorDomain ?? r.providerDomain ?? null } : null,
        periodStart: r.periodStart,
        periodEnd: r.periodEnd,
        reason: r.reason ?? "",
      });
    } else views.set(r.transactionId, { state: r.status === "skipped" ? "skipped" : "none" });
  }
  return views;
}

export async function readySuggestion(
  db: Database,
  userId: string,
  transactionId: string,
): Promise<{ itemId: string } | null> {
  const [row] = await db
    .select({ itemId: allocationSuggestion.itemId, status: allocationSuggestion.status })
    .from(allocationSuggestion)
    .where(
      and(eq(allocationSuggestion.userId, userId), eq(allocationSuggestion.transactionId, transactionId)),
    );
  return row?.status === "ready" && row.itemId ? { itemId: row.itemId } : null;
}

export async function skipSuggestion(db: Database, userId: string, transactionId: string): Promise<boolean> {
  const rows = await db
    .update(allocationSuggestion)
    .set({ status: "skipped" })
    .where(
      and(eq(allocationSuggestion.userId, userId), eq(allocationSuggestion.transactionId, transactionId)),
    )
    .returning({ id: allocationSuggestion.transactionId });
  return rows.length > 0;
}

export async function deleteSuggestion(db: Database, userId: string, transactionId: string): Promise<void> {
  await db
    .delete(allocationSuggestion)
    .where(
      and(eq(allocationSuggestion.userId, userId), eq(allocationSuggestion.transactionId, transactionId)),
    );
}
