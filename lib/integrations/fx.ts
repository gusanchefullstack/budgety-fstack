import "server-only";
import type { IsoDate } from "@/lib/domain/dates";
import { isFakeMode } from "@/lib/integrations/mode";

// D-060: Frankfurter v2 (free, no key): GET /v2/rate/{base}/{quote}?date=YYYY-MM-DD returns
// { date, base, quote, rate }, where date is the latest published rate on or before the one asked for.
const FRANKFURTER = "https://api.frankfurter.dev/v2/rate";
const TIMEOUT_MS = 5000;

export type FetchedRate = { date: IsoDate; rate: string };

// A JS number as a plain decimal string (never exponent notation), at most 10 decimals.
export function rateString(rate: number): string {
  return rate.toFixed(10).replace(/0+$/, "").replace(/\.$/, "");
}

// Tests (D-079): fixed rates per pair, dated the day asked for. "XAU" has no rate, to test the failure path.
const FAKE_TO_USD: Record<string, number> = { USD: 1, EUR: 1.1, GBP: 1.25, MXN: 0.05, JPY: 0.0065 };

function fakeRate(from: string, to: string, date: IsoDate): FetchedRate | null {
  const a = FAKE_TO_USD[from];
  const b = FAKE_TO_USD[to];
  if (a === undefined || b === undefined) return null;
  return { date, rate: rateString(a / b) };
}

export async function fetchRate(from: string, to: string, date: IsoDate): Promise<FetchedRate | null> {
  if (isFakeMode()) return fakeRate(from, to, date);
  try {
    const url = `${FRANKFURTER}/${encodeURIComponent(from)}/${encodeURIComponent(to)}?date=${date}`;
    const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
    if (!response.ok) return null;
    const body = (await response.json()) as { date?: unknown; rate?: unknown };
    if (typeof body.date !== "string" || typeof body.rate !== "number" || !(body.rate > 0)) return null;
    return { date: body.date, rate: rateString(body.rate) };
  } catch (error) {
    console.error("[integrations/fx]", error instanceof Error ? error.message : error);
    return null;
  }
}
