import "server-only";
import { and, eq, gte, lte } from "drizzle-orm";
import type { Database } from "@/lib/data/db";
import { fxRate } from "@/db/schema";
import { addDays, type IsoDate } from "@/lib/domain/dates";
import { FX_FALLBACK_DAYS, pickRate, SAME_CURRENCY, type PickedRate } from "@/lib/domain/fx";
import { fetchRate } from "@/lib/integrations/fx";

// The rate from → to on `date` (D-027): the cached rate for that day, else Frankfurter (cached forever),
// else the latest cached rate within FX_FALLBACK_DAYS, flagged approximate. Null when none exists.
export async function rateFor(
  db: Database,
  from: string,
  to: string,
  date: IsoDate,
): Promise<PickedRate | null> {
  if (from === to) return SAME_CURRENCY;
  const cached = async () =>
    db
      .select({ date: fxRate.date, rate: fxRate.rate })
      .from(fxRate)
      .where(
        and(
          eq(fxRate.fromCcy, from),
          eq(fxRate.toCcy, to),
          gte(fxRate.date, addDays(date, -FX_FALLBACK_DAYS)),
          lte(fxRate.date, date),
        ),
      );
  const before = pickRate(await cached(), date);
  if (before && !before.approximate) return before;
  const fetched = await fetchRate(from, to, date);
  if (fetched) {
    await db
      .insert(fxRate)
      .values({ fromCcy: from, toCcy: to, date: fetched.date, rate: fetched.rate })
      .onConflictDoNothing();
    // Frankfurter answers a weekend or holiday with the last published day: that is the rate for the date.
    if (fetched.date <= date && fetched.date >= addDays(date, -FX_FALLBACK_DAYS))
      return { rate: fetched.rate, rateDate: fetched.date, approximate: false };
  }
  return pickRate(await cached(), date);
}
