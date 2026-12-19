import "server-only";
import { and, asc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import type { Database } from "@/lib/data/db";
import { payor, provider, transaction } from "@/db/schema";
import { DETAILS_MAX, placeAddress, type BrandDetails, type BrandItem } from "@/lib/domain/brandDetails";

export type DetailsKind = "payor" | "provider";
const tableOf = (kind: DetailsKind) => (kind === "payor" ? payor : provider);

function missing(userId: string, kind: DetailsKind) {
  const table = tableOf(kind);
  return and(
    eq(table.userId, userId),
    isNull(table.archivedAt),
    isNull(table.detailsCheckedAt),
    or(isNull(table.domain), isNull(table.country)),
  );
}

export async function countMissingDetails(db: Database, userId: string, kind: DetailsKind): Promise<number> {
  return db.$count(tableOf(kind), missing(userId, kind));
}

// Those without a website first, with every distinct line of their transactions.
export async function itemsMissingDetails(
  db: Database,
  userId: string,
  kind: DetailsKind,
): Promise<(BrandItem & { id: string; has: { domain: boolean; country: boolean; address: boolean } })[]> {
  const rows =
    kind === "payor"
      ? (
          await db
            .select()
            .from(payor)
            .where(missing(userId, kind))
            .orderBy(sql`${payor.domain} is not null`, asc(payor.name))
            .limit(DETAILS_MAX)
        ).map((r) => ({ ...r, address: null }))
      : await db
          .select()
          .from(provider)
          .where(missing(userId, kind))
          .orderBy(sql`${provider.domain} is not null`, asc(provider.name))
          .limit(DETAILS_MAX);
  if (rows.length === 0) return [];
  const link = kind === "payor" ? transaction.payorId : transaction.providerId;
  const lines = await db
    .selectDistinct({ id: link, description: transaction.description })
    .from(transaction)
    .where(
      and(
        eq(transaction.userId, userId),
        inArray(
          link,
          rows.map((r) => r.id),
        ),
      ),
    );
  const byId = new Map<string, string[]>();
  for (const l of lines)
    if (l.id && l.description.trim()) byId.set(l.id, [...(byId.get(l.id) ?? []), l.description]);
  return rows.map((r) => ({
    id: r.id,
    kind,
    name: r.name,
    category: r.category,
    descriptions: byId.get(r.id) ?? [],
    // A payor has no address to fill.
    has: {
      domain: r.domain !== null,
      country: r.country !== null,
      address: kind === "payor" || r.address !== null,
    },
  }));
}

// These won't be asked about again: nothing was found, or the user decided on what was.
export async function markDetailsChecked(
  db: Pick<Database, "update">,
  userId: string,
  kind: DetailsKind,
  ids: string[],
): Promise<void> {
  if (ids.length === 0) return;
  const table = tableOf(kind);
  await db
    .update(table)
    .set({ detailsCheckedAt: new Date() })
    .where(and(eq(table.userId, userId), inArray(table.id, ids)));
}

// Fills only what is still blank, so nothing the user typed (even meanwhile) is replaced. Every row
// reviewed, also those left out (`dismissed`), counts as checked.
export async function applyDetails(
  db: Database,
  userId: string,
  kind: DetailsKind,
  rows: (BrandDetails & { id: string })[],
  dismissed: string[] = [],
): Promise<number> {
  return db.transaction(async (tx) => {
    let saved = 0;
    for (const r of rows) {
      const table = tableOf(kind);
      const address = kind === "provider" ? placeAddress(r) : null;
      const set = {
        ...(r.domain ? { domain: sql`coalesce(${table.domain}, ${r.domain})` } : {}),
        ...(r.country ? { country: sql`coalesce(${table.country}, ${r.country})` } : {}),
        ...(address
          ? { address: sql`coalesce(${provider.address}, ${JSON.stringify(address)}::jsonb)` }
          : {}),
      };
      if (Object.keys(set).length === 0) continue;
      const done = await tx
        .update(table)
        .set(set)
        .where(and(eq(table.id, r.id), eq(table.userId, userId), isNull(table.archivedAt)))
        .returning({ id: table.id });
      saved += done.length;
    }
    await markDetailsChecked(tx, userId, kind, [...rows.map((r) => r.id), ...dismissed]);
    return saved;
  });
}
