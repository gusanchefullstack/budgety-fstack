import "server-only";
import { and, count, eq, isNotNull, isNull, sql, type SQL } from "drizzle-orm";
import type { Database } from "@/lib/data/db";
import { provider, transaction, type Provider } from "@/db/schema";
import type { Address } from "@/db/schema/profile";
import { isSameProvider, type ProviderCategory, type ProviderSuggestion } from "@/lib/domain/providers";
import { clampPage, type ListQuery } from "@/lib/domain/listQuery";
import type { ProviderListSpec } from "@/lib/domain/entityLists";
import { isForeignKeyViolation } from "@/lib/data/errors";
import { lowerOf, orderFor, textSearch, type Page } from "@/lib/data/listing";
import type { DeleteResult } from "@/lib/data/accounts";

// Active providers, by name (S-07 matching and pickers).
export async function listProviders(db: Database, userId: string): Promise<Provider[]> {
  return db
    .select()
    .from(provider)
    .where(and(eq(provider.userId, userId), isNull(provider.archivedAt)))
    .orderBy(lowerOf(provider.name));
}

// AC-07.2 / AC-07.5: one favorite Provider per selection; an existing match is marked favorite instead.
export async function saveFavoriteSuggestions(
  db: Database,
  userId: string,
  selections: ProviderSuggestion[],
): Promise<{ created: number; marked: number }> {
  const existing = await db.select().from(provider).where(eq(provider.userId, userId));
  let created = 0;
  let marked = 0;
  for (const selection of selections) {
    const match = existing.find(
      (row) => (row.placeId !== null && row.placeId === selection.placeId) || isSameProvider(row, selection),
    );
    if (match) {
      if (!match.favorite) {
        await db
          .update(provider)
          .set({ favorite: true })
          .where(and(eq(provider.id, match.id), eq(provider.userId, userId)));
        match.favorite = true;
      }
      marked += 1;
      continue;
    }
    const [row] = await db
      .insert(provider)
      .values({
        userId,
        name: selection.name,
        category: selection.category,
        address: selection.address,
        country: selection.address.country || null,
        domain: selection.domain,
        placeId: selection.placeId,
        favorite: true,
      })
      .returning();
    if (row) existing.push(row);
    created += 1;
  }
  return { created, marked };
}

export type ProviderInput = {
  name: string;
  category: ProviderCategory;
  currency: string;
  country: string | null;
  address: Address | null;
  domain: string | null;
};

type ProviderQuery = ListQuery<ProviderListSpec["sorts"][number], keyof ProviderListSpec["filters"]>;

function conditions(userId: string, query: ProviderQuery): SQL | undefined {
  const { filters } = query;
  return and(
    eq(provider.userId, userId),
    filters.status === "archived" ? isNotNull(provider.archivedAt) : isNull(provider.archivedAt),
    textSearch(query.q, [provider.name, provider.domain]),
    filters.category ? eq(provider.category, filters.category as ProviderCategory) : undefined,
    filters.favorite === "1" ? eq(provider.favorite, true) : undefined,
  );
}

const sortColumns = { name: lowerOf(provider.name), created: provider.createdAt };

// F-11 + F-12
export async function listProvidersPage(
  db: Database,
  userId: string,
  query: ProviderQuery,
): Promise<Page<Provider>> {
  const where = conditions(userId, query);
  const [counted] = await db.select({ total: count() }).from(provider).where(where);
  const total = counted?.total ?? 0;
  const page = clampPage(query.page, total, query.size);
  const rows = await db
    .select()
    .from(provider)
    .where(where)
    .orderBy(...orderFor(sortColumns[query.sort], query.dir, provider.id))
    .limit(query.size)
    .offset((page - 1) * query.size);
  return { rows, total, page };
}

export async function countProviders(db: Database, userId: string): Promise<number> {
  const [counted] = await db.select({ total: count() }).from(provider).where(eq(provider.userId, userId));
  return counted?.total ?? 0;
}

export async function getProvider(db: Database, userId: string, id: string): Promise<Provider | null> {
  const [row] = await db
    .select()
    .from(provider)
    .where(and(eq(provider.id, id), eq(provider.userId, userId)));
  return row ?? null;
}

// AC-11.4: transaction forms (P5) offer active providers only. (listProviders above is the same rule.)
export const listSelectableProviders = listProviders;

export async function createProvider(db: Database, userId: string, input: ProviderInput): Promise<Provider> {
  const [row] = await db
    .insert(provider)
    .values({ ...input, userId })
    .returning();
  if (!row) throw new Error("[data/createProvider] insert returned no row");
  return row;
}

export async function updateProvider(
  db: Database,
  userId: string,
  id: string,
  input: ProviderInput,
): Promise<Provider | null> {
  const [row] = await db
    .update(provider)
    .set({
      ...input,
      // D-134: under a new name, its details can be looked up again.
      detailsCheckedAt: sql`case when ${provider.name} = ${input.name} then ${provider.detailsCheckedAt} end`,
    })
    .where(and(eq(provider.id, id), eq(provider.userId, userId)))
    .returning();
  return row ?? null;
}

export async function setProviderArchived(
  db: Database,
  userId: string,
  id: string,
  archived: boolean,
): Promise<boolean> {
  const rows = await db
    .update(provider)
    .set({ archivedAt: archived ? new Date() : null })
    .where(and(eq(provider.id, id), eq(provider.userId, userId)))
    .returning({ id: provider.id });
  return rows.length > 0;
}

// AC-11.5: flips the star and returns the new value (null when the provider isn't the user's).
export async function toggleProviderFavorite(
  db: Database,
  userId: string,
  id: string,
): Promise<boolean | null> {
  const current = await getProvider(db, userId, id);
  if (!current) return null;
  const [row] = await db
    .update(provider)
    .set({ favorite: !current.favorite })
    .where(and(eq(provider.id, id), eq(provider.userId, userId)))
    .returning({ favorite: provider.favorite });
  return row?.favorite ?? null;
}

// AC-11.3
export async function deleteProvider(db: Database, userId: string, id: string): Promise<DeleteResult> {
  const owned = await getProvider(db, userId, id);
  if (!owned) return "not_found";
  const [used] = await db.select({ total: count() }).from(transaction).where(eq(transaction.providerId, id));
  if ((used?.total ?? 0) > 0) return "has_transactions";
  try {
    await db.delete(provider).where(and(eq(provider.id, id), eq(provider.userId, userId)));
    return "deleted";
  } catch (error) {
    if (isForeignKeyViolation(error)) return "has_transactions";
    throw error;
  }
}
