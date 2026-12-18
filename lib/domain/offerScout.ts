import { z } from "zod";
import type { IsoDate } from "@/lib/domain/dates";

// AG-06 Offer Scout (F-26, D-057, D-122). Prices: web search $10 per 1,000; web fetch has no tool fee.
export const WEB_SEARCH_USD = 0.01;
export const MAX_SCOUT_SEARCHES = 2;
export const MAX_SCOUT_PAGES = 10;
// Favorites still without an offers page get one discovery search each in the weekly run (e.g. starred
// while the scout was paused), at most this many a week.
export const MAX_WEEKLY_DISCOVERIES = 3;
export const NEW_OFFER_DAYS = 7;

export type ScoutUsage = { tokensIn: number; tokensOut: number; searches: number };

export function scoutToolUsd(usage: ScoutUsage): number {
  return usage.searches * WEB_SEARCH_USD;
}

// Structured output of the discovery call (AC-26.1).
export const offersPageSchema = z.object({ url: z.string().max(500).nullable() });
export const offersPageJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["url"],
  properties: { url: { type: ["string", "null"] } },
} as const;

const rawOffer = z.object({
  provider: z.string().max(200).nullable(),
  title: z.string().min(1).max(200),
  summary: z.string().max(600),
  url: z.string().max(1000),
  validUntil: z.string().max(10).nullable(),
});
export const scoutSchema = z.object({ offers: z.array(rawOffer).max(30) });
export type RawOffer = z.infer<typeof rawOffer>;
export const scoutJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["offers"],
  properties: {
    offers: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["provider", "title", "summary", "url", "validUntil"],
        properties: {
          provider: { type: ["string", "null"] },
          title: { type: "string" },
          summary: { type: "string" },
          url: { type: "string" },
          validUntil: { type: ["string", "null"] },
        },
      },
    },
  },
} as const;

export type ScoutFavorite = { id: string; name: string; domain: string | null; pageUrl: string };
export type ScoutInput = {
  favorites: ScoutFavorite[];
  city: string | null;
  hobbies: string[];
  routines: string[];
  family: string[];
  today: IsoDate;
};

export function offersPagePrompt(name: string, domain: string | null): string {
  return [
    `Find the official web page where the business "${name}"${domain ? ` (${domain})` : ""} lists its current`,
    "deals, promotions, member offers or news for customers. Use one web search. Prefer a page on the",
    "business's own site. Answer with that page's URL, or null if there is no such page.",
  ].join(" ");
}

// The weekly prompt. People's names from the profile stay out of searches (architecture § 9).
export function scoutPrompt(input: ScoutInput): string {
  const lines = [
    `Today is ${input.today}. You look for money-saving offers for one person.`,
    "",
    "1. Fetch each of these pages of their favorite providers and note current offers, discounts, free",
    "   services or promotions a regular customer can use:",
    ...input.favorites.map((f) => `   - ${f.name}: ${f.pageUrl}`),
  ];
  const about = [
    input.city ? `lives in or near ${input.city}` : null,
    input.hobbies.length ? `hobbies: ${input.hobbies.join(", ")}` : null,
    input.routines.length ? `routines: ${input.routines.join("; ")}` : null,
    input.family.length ? `household: ${input.family.join("; ")}` : null,
  ].filter(Boolean);
  if (about.length > 0)
    lines.push(
      "",
      `2. Run at most ${MAX_SCOUT_SEARCHES} web searches for local opportunities that fit this person (for example a`,
      "   free class, a discounted pass or a $0 health check). Never put a person's name in a search.",
      `   About them: ${about.join(" · ")}.`,
    );
  lines.push(
    "",
    "Only list offers that are current, come from a page you actually read, and a regular customer can use.",
    "Skip generic marketing, job ads and expired offers. For each offer give: provider (exactly one of the",
    "names above, or null for an opportunity from step 2), a short title, a one or two sentence summary of",
    "what the person gets and any condition, the URL of the page it is on, and validUntil as YYYY-MM-DD if",
    "the page states an end date, else null. Return an empty list when there is nothing worth showing.",
  );
  return lines.join("\n");
}

export type CleanOffer = {
  providerId: string | null;
  title: string;
  summary: string;
  url: string;
  validUntil: IsoDate | null;
};

function httpUrl(value: string): string | null {
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;

// The model's offers made safe to store: provider names matched to the user's favorites (unknown names
// dropped, null kept as "for you"), http(s) links only, ended offers dropped, one per link and title.
export function cleanOffers(raw: RawOffer[], favorites: ScoutFavorite[], today: IsoDate): CleanOffer[] {
  const byName = new Map(favorites.map((f) => [f.name.trim().toLowerCase(), f.id]));
  const seen = new Set<string>();
  const out: CleanOffer[] = [];
  for (const offer of raw) {
    const url = httpUrl(offer.url);
    const title = offer.title.trim().slice(0, 120);
    if (!url || !title) continue;
    let providerId: string | null = null;
    if (offer.provider !== null) {
      providerId = byName.get(offer.provider.trim().toLowerCase()) ?? null;
      if (!providerId) continue;
    }
    const validUntil = offer.validUntil && ISO.test(offer.validUntil) ? (offer.validUntil as IsoDate) : null;
    if (validUntil && validUntil < today) continue;
    const key = `${url}\n${title.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ providerId, title, summary: offer.summary.trim().slice(0, 400), url, validUntil });
  }
  return out;
}

export function cleanOffersPageUrl(value: string | null): string | null {
  return value ? httpUrl(value) : null;
}
