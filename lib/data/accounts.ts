import "server-only";
import { and, count, eq, isNotNull, isNull, or, type SQL } from "drizzle-orm";
import type { Database } from "@/lib/data/db";
import { account, transaction, type Account } from "@/db/schema";
import type { AccountSource, AccountType } from "@/lib/domain/entities";
import { clampPage, type ListQuery } from "@/lib/domain/listQuery";
import type { AccountListSpec } from "@/lib/domain/entityLists";
import { isForeignKeyViolation } from "@/lib/data/errors";
import { lowerOf, orderFor, textSearch, type Page } from "@/lib/data/listing";

export type AccountInput = {
  name: string;
  institution: string;
  type: AccountType;
  currency: string;
  balance: string;
  country: string | null;
  domain: string | null;
};

type AccountQuery = ListQuery<AccountListSpec["sorts"][number], keyof AccountListSpec["filters"]>;

function conditions(userId: string, query: AccountQuery): SQL | undefined {
  const { filters } = query;
  return and(
    eq(account.userId, userId),
    filters.status === "archived" ? isNotNull(account.archivedAt) : isNull(account.archivedAt),
    textSearch(query.q, [account.name, account.institution]),
    filters.type ? eq(account.type, filters.type as AccountType) : undefined,
    filters.currency ? eq(account.currency, filters.currency) : undefined,
  );
}

const sortColumns = { name: lowerOf(account.name), created: account.createdAt, balance: account.balance };

// F-09 + F-12: one page of the user's accounts and the total that matches the same filters.
export async function listAccounts(
  db: Database,
  userId: string,
  query: AccountQuery,
): Promise<Page<Account>> {
  const where = conditions(userId, query);
  const [counted] = await db.select({ total: count() }).from(account).where(where);
  const total = counted?.total ?? 0;
  const page = clampPage(query.page, total, query.size);
  const rows = await db
    .select()
    .from(account)
    .where(where)
    .orderBy(...orderFor(sortColumns[query.sort], query.dir, account.id))
    .limit(query.size)
    .offset((page - 1) * query.size);
  return { rows, total, page };
}

export async function countAccounts(db: Database, userId: string): Promise<number> {
  const [counted] = await db.select({ total: count() }).from(account).where(eq(account.userId, userId));
  return counted?.total ?? 0;
}

export async function getAccount(db: Database, userId: string, id: string): Promise<Account | null> {
  const [row] = await db
    .select()
    .from(account)
    .where(and(eq(account.id, id), eq(account.userId, userId)));
  return row ?? null;
}

// Active accounts for pickers (transaction forms, P5): archived ones are never offered.
export async function listSelectableAccounts(db: Database, userId: string): Promise<Account[]> {
  return db
    .select()
    .from(account)
    .where(and(eq(account.userId, userId), isNull(account.archivedAt)))
    .orderBy(lowerOf(account.name));
}

export async function createAccount(
  db: Database,
  userId: string,
  input: AccountInput,
  source: AccountSource = "manual",
): Promise<Account> {
  const [row] = await db
    .insert(account)
    .values({ ...input, userId, source })
    .returning();
  if (!row) throw new Error("[data/createAccount] insert returned no row");
  return row;
}

export async function updateAccount(
  db: Database,
  userId: string,
  id: string,
  input: AccountInput,
): Promise<Account | null> {
  const [row] = await db
    .update(account)
    .set(input)
    .where(and(eq(account.id, id), eq(account.userId, userId)))
    .returning();
  return row ?? null;
}

export async function setAccountArchived(
  db: Database,
  userId: string,
  id: string,
  archived: boolean,
): Promise<boolean> {
  const rows = await db
    .update(account)
    .set({ archivedAt: archived ? new Date() : null })
    .where(and(eq(account.id, id), eq(account.userId, userId)))
    .returning({ id: account.id });
  return rows.length > 0;
}

export type DeleteResult = "deleted" | "has_transactions" | "not_found";

// AC-09.3: an account that any transaction uses (as source or transfer target) can't be deleted.
export async function deleteAccount(db: Database, userId: string, id: string): Promise<DeleteResult> {
  const owned = await getAccount(db, userId, id);
  if (!owned) return "not_found";
  const [used] = await db
    .select({ total: count() })
    .from(transaction)
    .where(or(eq(transaction.accountId, id), eq(transaction.toAccountId, id)));
  if ((used?.total ?? 0) > 0) return "has_transactions";
  try {
    await db.delete(account).where(and(eq(account.id, id), eq(account.userId, userId)));
    return "deleted";
  } catch (error) {
    // A transaction added between the check and the delete: the foreign key still blocks it.
    if (isForeignKeyViolation(error)) return "has_transactions";
    throw error;
  }
}
