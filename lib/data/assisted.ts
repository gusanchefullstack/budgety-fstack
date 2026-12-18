import "server-only";
import { aliasedTable, and, count, desc, eq, gte, inArray, isNull, lte, notExists, sql } from "drizzle-orm";
import type { Database } from "@/lib/data/db";
import { payor, provider, transaction } from "@/db/schema";
import { inferAssisted, type AssistedDraft, type HistoryRow } from "@/lib/domain/assistedBudget";
import { addMonths, type IsoDate } from "@/lib/domain/dates";
import { PAYOR_CATEGORY_LABELS } from "@/lib/domain/entities";
import { CATEGORY_LABELS } from "@/lib/domain/providers";

// F-14: the history an Assisted budget is suggested from — confirmed income and expenses of the last 12
// months with a payor or provider, neither reversed nor reversals, in the currency most of them use.
export async function assistedDraft(
  db: Database,
  userId: string,
  today: IsoDate,
): Promise<AssistedDraft | null> {
  const since = addMonths(today, -12);
  const reversal = aliasedTable(transaction, "reversal");
  const base = and(
    eq(transaction.userId, userId),
    inArray(transaction.type, ["income", "expense"]),
    inArray(transaction.status, ["confirmed", "allocated"]),
    gte(transaction.date, since),
    lte(transaction.date, today),
    isNull(transaction.reversalOfId),
    notExists(
      db
        .select({ one: sql`1` })
        .from(reversal)
        .where(eq(reversal.reversalOfId, transaction.id)),
    ),
    sql`(${transaction.payorId} is not null or ${transaction.providerId} is not null)`,
  );
  const [main] = await db
    .select({ currency: transaction.currency, n: count() })
    .from(transaction)
    .where(base)
    .groupBy(transaction.currency)
    .orderBy(desc(count()))
    .limit(1);
  if (!main) return null;

  const rows = await db
    .select({
      type: transaction.type,
      date: transaction.date,
      amount: transaction.amount,
      payorId: payor.id,
      payorName: payor.name,
      payorCategory: payor.category,
      providerId: provider.id,
      providerName: provider.name,
      providerCategory: provider.category,
    })
    .from(transaction)
    .leftJoin(payor, eq(payor.id, transaction.payorId))
    .leftJoin(provider, eq(provider.id, transaction.providerId))
    .where(and(base, eq(transaction.currency, main.currency)))
    .limit(5000);
  const history: HistoryRow[] = rows.flatMap((r): HistoryRow[] => {
    if (r.type === "income" && r.payorId)
      return [
        {
          kind: "income",
          date: r.date,
          amount: r.amount,
          entity: { kind: "payor", id: r.payorId, name: r.payorName ?? "" },
          category: PAYOR_CATEGORY_LABELS[r.payorCategory ?? "other"],
        },
      ];
    if (r.type === "expense" && r.providerId)
      return [
        {
          kind: "expense",
          date: r.date,
          amount: r.amount,
          entity: { kind: "provider", id: r.providerId, name: r.providerName ?? "" },
          category: CATEGORY_LABELS[r.providerCategory ?? "other"],
        },
      ];
    return [];
  });
  if (history.length === 0) return null;
  return inferAssisted(history, today, main.currency);
}
