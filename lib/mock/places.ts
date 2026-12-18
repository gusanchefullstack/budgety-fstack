import type { Address } from "@/db/schema/profile";
import type { PlaceResult } from "@/lib/domain/places";
import type { ProviderCategory, ProviderSuggestion } from "@/lib/domain/providers";

// The fake Google Places (D-079): fixed providers in New York, used when INTEGRATIONS_MODE=fake (CI, e2e,
// integration tests). fakePlaces answers in the Places (New) response shape so the real mapping and cache run.
type Seed = { id: string; name: string; category: ProviderCategory; street: string; domain: string | null };

const SEEDS: Seed[] = [
  { id: "con-edison", name: "Con Edison", category: "utilities", street: "4 Irving Pl", domain: "coned.com" },
  {
    id: "national-grid",
    name: "National Grid",
    category: "utilities",
    street: "1 MetroTech Center",
    domain: "nationalgrid.com",
  },
  {
    id: "city-water",
    name: "City Water Services",
    category: "utilities",
    street: "59-17 Junction Blvd",
    domain: null,
  },
  {
    id: "mount-sinai",
    name: "Mount Sinai Hospital",
    category: "healthcare",
    street: "1 Gustave L. Levy Pl",
    domain: "mountsinai.org",
  },
  {
    id: "cvs-pharmacy",
    name: "CVS Pharmacy",
    category: "healthcare",
    street: "1 Penn Plaza",
    domain: "cvs.com",
  },
  {
    id: "family-dental",
    name: "Family Dental Care",
    category: "healthcare",
    street: "210 W 35th St",
    domain: null,
  },
  { id: "verizon", name: "Verizon", category: "telecom", street: "140 West St", domain: "verizon.com" },
  {
    id: "t-mobile",
    name: "T-Mobile",
    category: "telecom",
    street: "1 Herald Square",
    domain: "t-mobile.com",
  },
  { id: "spectrum", name: "Spectrum", category: "telecom", street: "120 E 23rd St", domain: "spectrum.com" },
  {
    id: "whole-foods",
    name: "Whole Foods Market",
    category: "groceries",
    street: "250 7th Ave",
    domain: "wholefoodsmarket.com",
  },
  {
    id: "trader-joes",
    name: "Trader Joe's",
    category: "groceries",
    street: "675 6th Ave",
    domain: "traderjoes.com",
  },
  {
    id: "corner-market",
    name: "Corner Fresh Market",
    category: "groceries",
    street: "18 W 33rd St",
    domain: null,
  },
  { id: "rei", name: "REI", category: "entertainment", street: "303 Lafayette St", domain: "rei.com" },
  { id: "city-cinema", name: "City Cinema", category: "entertainment", street: "102 N 6th St", domain: null },
  {
    id: "yoga-studio",
    name: "Sunrise Yoga Studio",
    category: "entertainment",
    street: "41 W 25th St",
    domain: null,
  },
];

export function mockSuggestionsNear(near: Address): ProviderSuggestion[] {
  const address = (street: string): Address => ({
    street,
    city: near.city,
    zip: near.zip,
    state: near.state,
    country: near.country,
    lat: near.lat,
    lng: near.lng,
  });
  return SEEDS.map((seed) => ({
    placeId: `mock-${seed.id}`,
    name: seed.name,
    category: seed.category,
    address: address(seed.street),
    domain: seed.domain,
  }));
}

// Same point the fake geocoder returns (lib/integrations/maps.ts).
const FAKE_PLACE_POINT = { latitude: 40.7484, longitude: -73.9857 };

export function fakePlaces(category: ProviderCategory): PlaceResult[] {
  return SEEDS.filter((seed) => seed.category === category).map((seed) => {
    const [number = "", ...route] = seed.street.split(" ");
    return {
      id: `mock-${seed.id}`,
      displayName: { text: seed.name },
      addressComponents: [
        { longText: number, shortText: number, types: ["street_number"] },
        { longText: route.join(" "), shortText: route.join(" "), types: ["route"] },
        { longText: "New York", shortText: "New York", types: ["locality", "political"] },
        { longText: "New York", shortText: "NY", types: ["administrative_area_level_1", "political"] },
        { longText: "United States", shortText: "US", types: ["country", "political"] },
        { longText: "10001", shortText: "10001", types: ["postal_code"] },
      ],
      location: FAKE_PLACE_POINT,
      ...(seed.domain ? { websiteUri: `https://www.${seed.domain}/` } : {}),
    };
  });
}
