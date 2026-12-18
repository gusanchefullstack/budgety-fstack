import "server-only";
import { createHash } from "node:crypto";
import { and, gte, inArray } from "drizzle-orm";
import type { Database } from "@/lib/data/db";
import { placesCache, type Profile } from "@/db/schema";
import { isAddressEmpty } from "@/lib/domain/address";
import {
  dedupeAcrossCategories,
  PLACES_CACHE_DAYS,
  PLACES_DAILY_CALL_LIMIT,
  placesQueryKey,
  roundPoint,
  SEARCHED_CATEGORIES,
  suggestionsFromPlaces,
  type Point,
} from "@/lib/domain/places";
import type { ProviderSuggestion } from "@/lib/domain/providers";
import { geocodeAddress } from "@/lib/integrations/maps";
import { searchPlaces } from "@/lib/integrations/places";
import { addToAppCounter, getAppCounter } from "@/lib/data/usage";

const DAY_MS = 86_400_000;

function hashKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

export function placesCallsKey(now: Date): string {
  return `places_calls:${now.toISOString().slice(0, 10)}`;
}

async function pointOf(address: Profile["homeAddress"]): Promise<Point | null> {
  if (!address) return null;
  if (address.lat !== null && address.lng !== null) return { lat: address.lat, lng: address.lng };
  try {
    const geocoded = await geocodeAddress(address);
    return geocoded?.lat != null && geocoded.lng != null ? { lat: geocoded.lat, lng: geocoded.lng } : null;
  } catch (error) {
    console.error("[places] geocode failed:", error);
    return null;
  }
}

// AC-07.1 – AC-07.4: suggestions near the home address, or the job address when there is no home; null with
// neither (AC-07.3). Each category is served from places_cache when a row is under 30 days old (AC-07.4), else
// searched and cached. Categories that fail are left out and not cached; past the daily call limit (R-06) no
// new search runs. saveFavoritesAction calls this again to check the picks, and gets the cached rows.
export async function suggestionsFor(
  db: Database,
  profile: Profile,
  now: Date = new Date(),
): Promise<ProviderSuggestion[] | null> {
  const near = !isAddressEmpty(profile.homeAddress) ? profile.homeAddress : profile.jobAddress;
  if (!near || isAddressEmpty(near)) return null;
  const exact = await pointOf(near);
  if (!exact) return [];
  const at = roundPoint(exact);

  const hashes = new Map(
    SEARCHED_CATEGORIES.map((category) => [category, hashKey(placesQueryKey(at, category))]),
  );
  const fresh = await db
    .select({ queryHash: placesCache.queryHash, payload: placesCache.payload })
    .from(placesCache)
    .where(
      and(
        inArray(placesCache.queryHash, [...hashes.values()]),
        gte(placesCache.fetchedAt, new Date(now.getTime() - PLACES_CACHE_DAYS * DAY_MS)),
      ),
    );
  const cached = new Map(fresh.map((row) => [row.queryHash, row.payload as ProviderSuggestion[]]));

  const missing = SEARCHED_CATEGORIES.filter((category) => !cached.has(hashes.get(category)!));
  let searched = new Map<string, ProviderSuggestion[]>();
  if (missing.length > 0) {
    const callsKey = placesCallsKey(now);
    if ((await getAppCounter(db, callsKey)) + missing.length > PLACES_DAILY_CALL_LIMIT) {
      console.warn("[places] daily call limit reached; lookup skipped");
    } else {
      await addToAppCounter(db, callsKey, missing.length);
      const results = await Promise.allSettled(
        missing.map(async (category) => suggestionsFromPlaces(category, await searchPlaces(category, at))),
      );
      searched = new Map();
      for (const [index, result] of results.entries()) {
        const category = missing[index]!;
        if (result.status === "rejected") {
          console.error(`[places] ${category} search failed:`, result.reason);
          continue;
        }
        const queryHash = hashes.get(category)!;
        searched.set(queryHash, result.value);
        await db
          .insert(placesCache)
          .values({ queryHash, payload: result.value, fetchedAt: now })
          .onConflictDoUpdate({
            target: placesCache.queryHash,
            set: { payload: result.value, fetchedAt: now },
          });
      }
    }
  }

  return dedupeAcrossCategories(
    SEARCHED_CATEGORIES.map((category) => {
      const queryHash = hashes.get(category)!;
      return cached.get(queryHash) ?? searched.get(queryHash) ?? [];
    }),
  );
}

// Test helper scope: removes the cache rows of one point (integration tests).
export async function clearPlacesCache(db: Database, point: Point): Promise<void> {
  const at = roundPoint(point);
  await db.delete(placesCache).where(
    inArray(
      placesCache.queryHash,
      SEARCHED_CATEGORIES.map((category) => hashKey(placesQueryKey(at, category))),
    ),
  );
}
