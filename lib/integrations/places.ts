import "server-only";
import { PLACES_QUERIES, PLACES_RADIUS_METERS, type PlaceResult, type Point } from "@/lib/domain/places";
import type { ProviderCategory } from "@/lib/domain/providers";
import { fakePlaces } from "@/lib/mock/places";
import { isFakeMode, requireEnv } from "@/lib/integrations/mode";

const NEARBY_URL = "https://places.googleapis.com/v1/places:searchNearby";
const TEXT_URL = "https://places.googleapis.com/v1/places:searchText";
// websiteUri (for logos) puts these calls on the Enterprise SKU (D-125); nothing else is asked for.
const FIELD_MASK = "places.id,places.displayName,places.addressComponents,places.location,places.websiteUri";
const TIMEOUT_MS = 8000;
const MAX_RESULTS = 10;

// One category's places around a point (Places API (New), server key). Throws on any HTTP or API error,
// so the caller can leave that category out and not cache the failure.
export async function searchPlaces(
  category: Exclude<ProviderCategory, "other">,
  at: Point,
): Promise<PlaceResult[]> {
  if (isFakeMode()) return fakePlaces(category);
  const query = PLACES_QUERIES[category];
  const circle = { center: { latitude: at.lat, longitude: at.lng }, radius: PLACES_RADIUS_METERS };
  const body =
    query.kind === "nearby"
      ? {
          includedPrimaryTypes: query.primaryTypes,
          maxResultCount: MAX_RESULTS,
          locationRestriction: { circle },
        }
      : { textQuery: query.textQuery, pageSize: MAX_RESULTS, locationBias: { circle } };
  const response = await fetch(query.kind === "nearby" ? NEARBY_URL : TEXT_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": requireEnv("GOOGLE_MAPS_SERVER_KEY"),
      "X-Goog-FieldMask": FIELD_MASK,
    },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`[places] HTTP ${response.status} for ${category}`);
  const data = (await response.json()) as { places?: PlaceResult[] };
  return data.places ?? [];
}
