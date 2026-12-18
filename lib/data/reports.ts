import "server-only";
import { aliasedTable, and, asc, eq, gte, isNull, lte, ne, notExists, or, sql } from "drizzle-orm";
import type { Database } from "@/lib/data/db";
import { account, bucket, budget, budgetItem, category, transaction } from "@/db/schema";
import { getBudget } from "@/lib/data/budgets";
import { rateFor } from "@/lib/data/fx";
import { dashboardBudget } from "@/lib/domain/dashboard";
import type { IsoDate } from "@/lib/domain/dates";
import { convert } from "@/lib/domain/fx";
import {
  reportRange,
  type ReportInput,
  type ReportRange,
  type ReportTransaction,
} from "@/lib/domain/reports";

export type ReportBudgetOption = { id: string; name: string; startDate: IsoDate; endDate: IsoDate };

// The user's budgets a report can read: every one but drafts, newest first.
export async function reportBudgets(
  db: Database,
  userId: string,
): Promise<(ReportBudgetOption & { status: string })[]> {
  return db
    .select({
      id: budget.id,
      name: budget.name,
      startDate: budget.startDate,
      endDate: budget.endDate,
      status: budget.status,
    })
    .from(budget)
    .where(and(eq(budget.userId, userId), ne(budget.status, "draft")))
    .orderBy(asc(budget.startDate));
}

// A reversed transaction and its reversal cancel out wherever their dates fall (the reversal is dated the
// day it was made), so reports leave both out, as the bucket totals do.
function notReversed(db: Database) {
  const reversal = aliasedTable(transaction, "reversal");
  return and(
    isNull(transaction.reversalOfId),
    notExists(
      db
        .select({ one: sql`1` })
        .from(reversal)
        .where(eq(reversal.reversalOfId, transaction.id)),
    ),
  );
}

// F-22 (AC-22.1): everything the reports read for one of the user's budgets and a range, in its base
// currency. Another user's budget, or a draft, gives null; no budget asked for gives the dashboard's.
export async function reportInput(
  db: Database,
  userId: string,
  today: IsoDate,
  requested: { budget?: string; from?: string; to?: string },
): Promise<{ input: ReportInput; budgets: ReportBudgetOption[] } | null> {
  const budgets = await reportBudgets(db, userId);
  const chosen = requested.budget
    ? budgets.find((b) => b.id === requested.budget)
    : dashboardBudget(budgets, today);
  if (!chosen) return null;
  const detail = await getBudget(db, userId, chosen.id);
  if (!detail) return null;
  const range = reportRange(detail, today, { from: requested.from, to: requested.to });
  const [allocated, flows, accounts] = await Promise.all([
    allocatedTo(db, userId, detail.id, range),
    accountFlows(db, userId, detail.baseCurrency, range),
    db
      .select({
        id: account.id,
        name: account.name,
        type: account.type,
        institution: account.institution,
        domain: account.domain,
      })
      .from(account)
      .where(eq(account.userId, userId))
      .orderBy(asc(account.name)),
  ]);
  return {
    budgets: budgets.map((b) => ({ id: b.id, name: b.name, startDate: b.startDate, endDate: b.endDate })),
    input: {
      budget: detail,
      range,
      today,
      allocated,
      flows,
      accounts: accounts.map((a) => ({
        id: a.id,
        name: a.name,
        institution: a.type === "cash" ? null : a.institution,
        domain: a.domain,
      })),
    },
  };
}

// R3/R4: income and expenses allocated to this budget's buckets, at their stored base amount (rule 13).
export async function allocatedTo(
  db: Database,
  userId: string,
  budgetId: string,
  range: ReportRange,
): Promise<ReportTransaction[]> {
  const rows = await db
    .select({
      date: transaction.date,
      type: transaction.type,
      base: transaction.baseAmount,
      accountId: transaction.accountId,
    })
    .from(transaction)
    .innerJoin(bucket, eq(bucket.id, transaction.bucketId))
    .innerJoin(budgetItem, eq(budgetItem.id, bucket.itemId))
    .innerJoin(category, eq(category.id, budgetItem.categoryId))
    .where(
      and(
        eq(transaction.userId, userId),
        eq(transaction.status, "allocated"),
        eq(category.budgetId, budgetId),
        gte(transaction.date, range.from),
        lte(transaction.date, range.to),
        notReversed(db),
      ),
    );
  return rows.flatMap((r) =>
    r.base === null || r.type === "transfer"
      ? []
      : [
          {
            date: r.date,
            type: r.type,
            base: r.base,
            accountId: r.accountId,
            toAccountId: null,
          },
        ],
  );
}

// R6: every confirmed movement of the user's accounts in the range, transfers included. Allocated rows use
// their stored base amount; the others convert the account-currency amount at the date's rate (D-027).
// A movement with no rate is left out rather than guessed.
async function accountFlows(
  db: Database,
  userId: string,
  baseCurrency: string,
  range: ReportRange,
): Promise<ReportTransaction[]> {
  const rows = await db
    .select({
      date: transaction.date,
      type: transaction.type,
      status: transaction.status,
      baseAmount: transaction.baseAmount,
      accountAmount: transaction.accountAmount,
      accountCurrency: account.currency,
      accountId: transaction.accountId,
      toAccountId: transaction.toAccountId,
    })
    .from(transaction)
    .innerJoin(account, eq(account.id, transaction.accountId))
    .where(
      and(
        eq(transaction.userId, userId),
        or(eq(transaction.status, "confirmed"), eq(transaction.status, "allocated")),
        gte(transaction.date, range.from),
        lte(transaction.date, range.to),
        notReversed(db),
      ),
    );
  const rates = new Map<string, string | null>();
  const rate = async (currency: string, date: IsoDate) => {
    const key = `${currency}:${date}`;
    if (!rates.has(key)) rates.set(key, (await rateFor(db, currency, baseCurrency, date))?.rate ?? null);
    return rates.get(key) ?? null;
  };
  const out: ReportTransaction[] = [];
  for (const r of rows) {
    let base: string | null = null;
    if (r.status === "allocated" && r.baseAmount !== null && r.type !== "transfer") base = r.baseAmount;
    else if (r.accountCurrency === baseCurrency) base = r.accountAmount;
    else {
      const found = await rate(r.accountCurrency, r.date);
      base = found ? convert(r.accountAmount, found, baseCurrency) : null;
    }
    if (base === null) continue;
    out.push({
      date: r.date,
      type: r.type,
      base,
      accountId: r.accountId,
      toAccountId: r.toAccountId,
    });
  }
  return out;
}
