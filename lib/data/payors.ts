import "server-only";
import { and, count, eq, isNotNull, isNull, sql, type SQL } from "drizzle-orm";
import type { Database } from "@/lib/data/db";
import { payor, transaction, type Payor } from "@/db/schema";
import type { PayorCategory } from "@/lib/domain/entities";
import { clampPage, type ListQuery } from "@/lib/domain/listQuery";
import type { PayorListSpec } from "@/lib/domain/entityLists";
import { isForeignKeyViolation } from "@/lib/data/errors";
import { lowerOf, orderFor, textSearch, type Page } from "@/lib/data/listing";
import type { DeleteResult } from "@/lib/data/accounts";

export type PayorInput = {
  name: string;
  category: PayorCategory;
  currency: string;
  country: string | null;
  domain: string | null;
};

type PayorQuery = ListQuery<PayorListSpec["sorts"][number], keyof PayorListSpec["filters"]>;

function conditions(userId: string, query: PayorQuery): SQL | undefined {
  const { filters } = query;
  return and(
    eq(payor.userId, userId),
    filters.status === "archived" ? isNotNull(payor.archivedAt) : isNull(payor.archivedAt),
    textSearch(query.q, [payor.name, payor.domain]),
    filters.category ? eq(payor.category, filters.category as PayorCategory) : undefined,
    filters.currency ? eq(payor.currency, filters.currency) : undefined,
  );
}

const sortColumns = { name: lowerOf(payor.name), created: payor.createdAt };

export async function listPayors(db: Database, userId: string, query: PayorQuery): Promise<Page<Payor>> {
  const where = conditions(userId, query);
  const [counted] = await db.select({ total: count() }).from(payor).where(where);
  const total = counted?.total ?? 0;
  const page = clampPage(query.page, total, query.size);
  const rows = await db
    .select()
    .from(payor)
    .where(where)
    .orderBy(...orderFor(sortColumns[query.sort], query.dir, payor.id))
    .limit(query.size)
    .offset((page - 1) * query.size);
  return { rows, total, page };
}

export async function countPayors(db: Database, userId: string): Promise<number> {
  const [counted] = await db.select({ total: count() }).from(payor).where(eq(payor.userId, userId));
  return counted?.total ?? 0;
}

export async function getPayor(db: Database, userId: string, id: string): Promise<Payor | null> {
  const [row] = await db
    .select()
    .from(payor)
    .where(and(eq(payor.id, id), eq(payor.userId, userId)));
  return row ?? null;
}

// AC-10.4: transaction forms (P5) offer active payors only.
export async function listSelectablePayors(db: Database, userId: string): Promise<Payor[]> {
  return db
    .select()
    .from(payor)
    .where(and(eq(payor.userId, userId), isNull(payor.archivedAt)))
    .orderBy(lowerOf(payor.name));
}

export async function createPayor(db: Database, userId: string, input: PayorInput): Promise<Payor> {
  const [row] = await db
    .insert(payor)
    .values({ ...input, userId })
    .returning();
  if (!row) throw new Error("[data/createPayor] insert returned no row");
  return row;
}

export async function updatePayor(
  db: Database,
  userId: string,
  id: string,
  input: PayorInput,
): Promise<Payor | null> {
  const [row] = await db
    .update(payor)
    .set({
      ...input,
      // D-134: under a new name, its details can be looked up again.
      detailsCheckedAt: sql`case when ${payor.name} = ${input.name} then ${payor.detailsCheckedAt} end`,
    })
    .where(and(eq(payor.id, id), eq(payor.userId, userId)))
    .returning();
  return row ?? null;
}

export async function setPayorArchived(
  db: Database,
  userId: string,
  id: string,
  archived: boolean,
): Promise<boolean> {
  const rows = await db
    .update(payor)
    .set({ archivedAt: archived ? new Date() : null })
    .where(and(eq(payor.id, id), eq(payor.userId, userId)))
    .returning({ id: payor.id });
  return rows.length > 0;
}

// AC-10.3
export async function deletePayor(db: Database, userId: string, id: string): Promise<DeleteResult> {
  const owned = await getPayor(db, userId, id);
  if (!owned) return "not_found";
  const [used] = await db.select({ total: count() }).from(transaction).where(eq(transaction.payorId, id));
  if ((used?.total ?? 0) > 0) return "has_transactions";
  try {
    await db.delete(payor).where(and(eq(payor.id, id), eq(payor.userId, userId)));
    return "deleted";
  } catch (error) {
    if (isForeignKeyViolation(error)) return "has_transactions";
    throw error;
  }
}
