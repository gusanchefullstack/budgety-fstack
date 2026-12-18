import type { Address } from "@/db/schema/profile";
import { addressFromGeocode } from "@/lib/domain/address";
import {
  MAX_SUGGESTIONS_PER_CATEGORY,
  providerCategories,
  type ProviderCategory,
  type ProviderSuggestion,
} from "@/lib/domain/providers";

export const PLACES_CACHE_DAYS = 30;
// R-06: app-wide Places calls per UTC day; a lookup that would pass it is skipped (no suggestions).
export const PLACES_DAILY_CALL_LIMIT = 160;
export const PLACES_RADIUS_METERS = 5000;
// Bump when the queries or the mapping change, so old cache rows stop matching.
const CACHE_VERSION = 2;

// How each category is searched (D-125). Places has no type for utility companies, so Utilities uses Text
// Search; the rest use Nearby Search on the place's primary type (Places Table A, checked against the live
// API), so a hotel with a gym or a store with a pharmacy counter isn't listed.
export type PlacesQuery = { kind: "nearby"; primaryTypes: string[] } | { kind: "text"; textQuery: string };

export const PLACES_QUERIES: Record<Exclude<ProviderCategory, "other">, PlacesQuery> = {
  utilities: { kind: "text", textQuery: "electric and gas utility company" },
  healthcare: {
    kind: "nearby",
    primaryTypes: ["hospital", "pharmacy", "dentist", "doctor", "medical_clinic"],
  },
  groceries: { kind: "nearby", primaryTypes: ["supermarket", "grocery_store"] },
  telecom: { kind: "nearby", primaryTypes: ["telecommunications_service_provider", "cell_phone_store"] },
  housing: {
    kind: "nearby",
    primaryTypes: ["real_estate_agency", "apartment_complex", "moving_company", "home_improvement_store"],
  },
  transport: { kind: "nearby", primaryTypes: ["gas_station", "transit_station", "car_repair", "parking"] },
  entertainment: {
    kind: "nearby",
    primaryTypes: [
      "gym",
      "fitness_center",
      "movie_theater",
      "yoga_studio",
      "book_store",
      "sporting_goods_store",
    ],
  },
  education: {
    kind: "nearby",
    primaryTypes: ["school", "university", "preschool", "child_care_agency", "library"],
  },
};

export const SEARCHED_CATEGORIES = providerCategories.filter(
  (category): category is Exclude<ProviderCategory, "other"> => category !== "other",
);

export type Point = { lat: number; lng: number };

// ~110 m: nearby addresses share a cache row, and the search runs from this same rounded point.
export function roundPoint(point: Point): Point {
  return { lat: Math.round(point.lat * 1000) / 1000, lng: Math.round(point.lng * 1000) / 1000 };
}

// AC-07.4: the cache key of one category's lookup at a (rounded) point.
export function placesQueryKey(point: Point, category: ProviderCategory): string {
  const rounded = roundPoint(point);
  return `v${CACHE_VERSION}:${rounded.lat.toFixed(3)},${rounded.lng.toFixed(3)}:${category}`;
}

// The parts of a Places (New) result we ask for (field mask in lib/integrations/places.ts).
export type PlaceComponent = { longText?: string; shortText?: string; types?: string[] };
export type PlaceResult = {
  id: string;
  displayName?: { text: string };
  addressComponents?: PlaceComponent[];
  location?: { latitude: number; longitude: number };
  websiteUri?: string;
};

// "https://www1.nyc.gov/site" → "nyc.gov": the domain Logo.dev looks up.
export function domainFromWebsite(uri: string | undefined): string | null {
  if (!uri) return null;
  try {
    const host = new URL(uri).hostname.toLowerCase().replace(/^www\d*\./, "");
    return host.includes(".") ? host : null;
  } catch {
    return null;
  }
}

function addressOf(place: PlaceResult): Address | null {
  if (!place.addressComponents || !place.location) return null;
  const components = place.addressComponents.map((component) => ({
    long_name: component.longText ?? "",
    short_name: component.shortText ?? "",
    types: component.types ?? [],
  }));
  const address = addressFromGeocode(components, place.location.latitude, place.location.longitude);
  return address.street || address.city ? address : null;
}

// One category's results as suggestions: needs a name and an address; at most one per website (a chain's
// "customer service" and main listing) and per name (two "Penn Station" entrances), and at most 10.
export function suggestionsFromPlaces(
  category: ProviderCategory,
  places: PlaceResult[],
): ProviderSuggestion[] {
  const seenDomains = new Set<string>();
  const seenNames = new Set<string>();
  const out: ProviderSuggestion[] = [];
  for (const place of places) {
    const name = place.displayName?.text.trim();
    const address = addressOf(place);
    if (!name || !address) continue;
    const key = name.toLowerCase().replace(/\s+/g, " ");
    if (seenNames.has(key)) continue;
    seenNames.add(key);
    const domain = domainFromWebsite(place.websiteUri);
    if (domain) {
      if (seenDomains.has(domain)) continue;
      seenDomains.add(domain);
    }
    out.push({ placeId: place.id, name, category, address, domain });
    if (out.length === MAX_SUGGESTIONS_PER_CATEGORY) break;
  }
  return out;
}

// A place can match two categories (a pharmacy that is also a grocery): it is shown once, in the first.
export function dedupeAcrossCategories(groups: ProviderSuggestion[][]): ProviderSuggestion[] {
  const seen = new Set<string>();
  return groups.flat().filter((suggestion) => {
    if (seen.has(suggestion.placeId)) return false;
    seen.add(suggestion.placeId);
    return true;
  });
}
