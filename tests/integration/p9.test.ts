import { eq, inArray, isNull, and } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Database } from "@/lib/data/db";
import type { Profile } from "@/db/schema";
import { usageCounter } from "@/db/schema";
import { emptyAddress } from "@/lib/domain/address";
import { PLACES_DAILY_CALL_LIMIT, SEARCHED_CATEGORIES, type Point } from "@/lib/domain/places";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/analytics/server", () => ({ captureServerEvent: vi.fn() }));
// Counts calls to the (fake) Places API while keeping its answers.
const searchPlaces = vi.hoisted(() => vi.fn());
vi.mock("@/lib/integrations/places", async (importActual) => {
  const actual = await importActual<typeof import("@/lib/integrations/places")>();
  searchPlaces.mockImplementation(actual.searchPlaces);
  return { searchPlaces };
});

let db: Database;
const suggestions = await import("@/lib/data/suggestions");
const points: Point[] = [];
const callKeys: string[] = [];

beforeAll(async () => {
  const { createDb } = await import("@/lib/data/db");
  db = createDb(process.env.DATABASE_URL_TEST ?? "");
});

beforeEach(() => searchPlaces.mockClear());

afterAll(async () => {
  for (const point of points) await suggestions.clearPlacesCache(db, point);
  if (callKeys.length > 0)
    await db
      .delete(usageCounter)
      .where(and(isNull(usageCounter.userId), inArray(usageCounter.key, callKeys)));
});

// A profile at a point no other test uses, so the global cache starts empty for it.
function profileAt(): { profile: Profile; point: Point } {
  const point = { lat: 10 + Math.random() * 50, lng: -120 + Math.random() * 40 };
  points.push(point);
  const home = {
    ...emptyAddress,
    street: "1 Main St",
    city: "Somewhere",
    country: "United States",
    ...point,
  };
  return { profile: { homeAddress: home, jobAddress: null } as unknown as Profile, point };
}

function day(iso: string): Date {
  const now = new Date(`${iso}T12:00:00Z`);
  callKeys.push(suggestions.placesCallsKey(now));
  return now;
}

describe("Places suggestions (F-07)", () => {
  it("AC-07.4 a repeat lookup for the same address and categories is served from places_cache, with no API call", async () => {
    const { profile } = profileAt();
    const now = day("2031-01-10");
    const first = await suggestions.suggestionsFor(db, profile, now);
    expect(searchPlaces).toHaveBeenCalledTimes(SEARCHED_CATEGORIES.length);
    expect(first?.map((suggestion) => suggestion.name)).toContain("Con Edison");

    searchPlaces.mockClear();
    // The page load and then saveFavoritesAction's check both read the cache.
    expect(await suggestions.suggestionsFor(db, profile, now)).toEqual(first);
    expect(await suggestions.suggestionsFor(db, profile, new Date(now.getTime() + 29 * 86_400_000))).toEqual(
      first,
    );
    expect(searchPlaces).not.toHaveBeenCalled();
  });

  it("AC-07.4 a cached lookup older than 30 days searches again", async () => {
    const { profile } = profileAt();
    const now = day("2031-02-01");
    await suggestions.suggestionsFor(db, profile, now);
    searchPlaces.mockClear();
    await suggestions.suggestionsFor(db, profile, day("2031-03-04"));
    expect(searchPlaces).toHaveBeenCalledTimes(SEARCHED_CATEGORIES.length);
  });

  it("AC-07.4 a failed category is left out and not cached, so the next lookup retries only that category", async () => {
    const { profile } = profileAt();
    const now = day("2031-04-01");
    searchPlaces.mockImplementationOnce(async () => {
      throw new Error("HTTP 500");
    });
    const first = await suggestions.suggestionsFor(db, profile, now);
    expect(first?.some((suggestion) => suggestion.category === "utilities")).toBe(false);
    searchPlaces.mockClear();
    const second = await suggestions.suggestionsFor(db, profile, now);
    expect(searchPlaces).toHaveBeenCalledTimes(1);
    expect(second?.some((suggestion) => suggestion.category === "utilities")).toBe(true);
  });

  it("R-06 past the daily Places call limit no search runs and no suggestions are shown", async () => {
    const { profile } = profileAt();
    const now = day("2031-05-01");
    const usage = await import("@/lib/data/usage");
    await usage.addToAppCounter(db, suggestions.placesCallsKey(now), PLACES_DAILY_CALL_LIMIT - 1);
    expect(await suggestions.suggestionsFor(db, profile, now)).toEqual([]);
    expect(searchPlaces).not.toHaveBeenCalled();
    const [row] = await db
      .select({ value: usageCounter.value })
      .from(usageCounter)
      .where(and(isNull(usageCounter.userId), eq(usageCounter.key, suggestions.placesCallsKey(now))));
    expect(row?.value).toBe(PLACES_DAILY_CALL_LIMIT - 1);
  });

  it("AC-07.3 no home or job address gives no lookup", async () => {
    const profile = { homeAddress: null, jobAddress: { ...emptyAddress } } as unknown as Profile;
    expect(await suggestions.suggestionsFor(db, profile, day("2031-06-01"))).toBeNull();
    expect(searchPlaces).not.toHaveBeenCalled();
  });
});
