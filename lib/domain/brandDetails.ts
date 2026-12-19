import type { Address } from "@/db/schema/profile";
import { isValidCountry, normalizeDomain } from "@/lib/domain/entities";

// D-134: the website, country and city AG-07 suggests for a payor or provider. The agent only suggests;
// everything here is checked in code, and a field that doesn't pass is left blank.

export type BrandItem = {
  kind: "payor" | "provider" | "bank";
  name: string;
  category: string | null;
  // Every distinct statement line of this payor or provider; the agent sees the first few.
  descriptions: string[];
};
export type RawBrandDetails = {
  website: string | null;
  country: string | null;
  city: string | null;
  state: string | null;
};
export type BrandDetails = {
  domain: string | null;
  country: string | null;
  city: string | null;
  state: string | null;
};

export const NO_DETAILS: BrandDetails = { domain: null, country: null, city: null, state: null };
export const DETAILS_BATCH = 40;
export const DETAILS_SAMPLES = 3;
export const DETAILS_MAX = 200;
export const DAILY_DETAILS_LIMIT = 5;

export const DETAILS_MESSAGES = {
  limit: `You've looked up details ${DAILY_DETAILS_LIMIT} times today. Try again tomorrow.`,
  failed: "We couldn't look up the details. Try again in a moment.",
  badWebsite: "Enter websites like example.com",
  none: "Select at least one to save",
};

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// The place must be printed on every line: a chain with lines from two cities has no single address, and
// a city the agent made up is on none.
function printedPlace(
  rawCity: string | null,
  rawState: string | null,
  descriptions: string[],
): Pick<BrandDetails, "city" | "state"> {
  const city = (rawCity ?? "").trim().replace(/\s+/g, " ");
  const nowhere = { city: null, state: null };
  if (!/^\p{L}[\p{L} .'-]{2,59}$/u.test(city) || descriptions.length === 0) return nowhere;
  const cityText = escape(city).replace(/ /g, "\\s+");
  const onEvery = (pattern: string) => {
    const re = new RegExp(pattern, "iu");
    return descriptions.every((d) => re.test(d));
  };
  if (!onEvery(`(?<!\\p{L})${cityText}`)) return nowhere;
  const state = (rawState ?? "").trim().toUpperCase();
  // Banks often print them joined: "SAN FRANCISCOCA".
  const stateShown = /^[A-Z]{2,3}$/.test(state) && onEvery(`(?<!\\p{L})${cityText}[\\s,]*${state}(?!\\p{L})`);
  return { city: titleCase(city), state: stateShown ? state : null };
}

function titleCase(city: string): string {
  return city.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (_, gap: string, letter: string) => {
    return gap + letter.toUpperCase();
  });
}

export function cleanDetails(raw: RawBrandDetails, descriptions: string[]): BrandDetails {
  const country = (raw.country ?? "").trim().toUpperCase();
  return {
    domain: raw.website ? normalizeDomain(raw.website) : null,
    country: isValidCountry(country) ? country : null,
    ...printedPlace(raw.city, raw.state, descriptions),
  };
}

export function hasDetails(d: BrandDetails): boolean {
  return Boolean(d.domain || d.country || d.city);
}

// The country code lives in the provider's own column, so the address keeps only the place.
export function placeAddress(d: Pick<BrandDetails, "city" | "state">): Address | null {
  if (!d.city) return null;
  return { street: "", city: d.city, zip: "", state: d.state ?? "", country: "", lat: null, lng: null };
}

export function placeLabel(
  d: Pick<BrandDetails, "city" | "state" | "country">,
  countryName: (code: string) => string | undefined,
): string {
  const country = d.country ? (countryName(d.country) ?? d.country) : "";
  return [d.city, d.state, country].filter(Boolean).join(", ");
}

// One row of the "Complete details" review, as suggested and as sent back.
export type DetailsSuggestion = BrandDetails & { id: string; name: string };

// What the browser sends back is checked again before it's saved.
export function parseDetails(value: unknown): BrandDetails | "bad_website" {
  const v = (value ?? {}) as Record<string, unknown>;
  const text = (key: string, max: number) => {
    const s = v[key];
    return typeof s === "string" ? s.trim().slice(0, max) : "";
  };
  const website = text("domain", 300);
  const domain = website ? normalizeDomain(website) : null;
  if (website && !domain) return "bad_website";
  const country = text("country", 2).toUpperCase();
  const city = text("city", 60);
  return {
    domain,
    country: isValidCountry(country) ? country : null,
    city: city || null,
    state: city ? text("state", 3).toUpperCase() || null : null,
  };
}
