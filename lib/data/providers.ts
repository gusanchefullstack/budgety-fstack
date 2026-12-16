import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import type { Database } from "@/lib/data/db";
import { provider, type Provider } from "@/db/schema";
import { isSameProvider, type ProviderSuggestion } from "@/lib/domain/providers";

export async function listProviders(db: Database, userId: string): Promise<Provider[]> {
  return db
    .select()
    .from(provider)
    .where(and(eq(provider.userId, userId), isNull(provider.archivedAt)));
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
