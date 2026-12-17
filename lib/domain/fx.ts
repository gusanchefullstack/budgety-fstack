// FX conversion (D-027, D-094, rule 11). Rates are decimal strings; money stays exact (no floats).
import { currencyFractionDigits } from "./entities";
import { addDays, daysBetween, type IsoDate } from "./dates";

// How far back a cached rate may be used when the date itself has none (weekends, holidays, outages).
export const FX_FALLBACK_DAYS = 7;

function toUnits(value: string): { units: bigint; scale: number } {
  const trimmed = value.trim();
  const negative = trimmed.startsWith("-");
  const [whole = "0", fraction = ""] = trimmed.replace(/^[-+]/, "").split(".");
  const units = BigInt(`${whole || "0"}${fraction}`);
  return { units: negative ? -units : units, scale: fraction.length };
}

function fromUnits(units: bigint, scale: number): string {
  const negative = units < BigInt(0);
  const abs = (negative ? -units : units).toString().padStart(scale + 1, "0");
  const whole = abs.slice(0, abs.length - scale) || "0";
  const fraction = scale > 0 ? abs.slice(abs.length - scale).replace(/0+$/, "") : "";
  return `${negative ? "-" : ""}${whole}${fraction ? `.${fraction}` : ""}`;
}

// amount × rate, rounded half away from zero to `digits` decimals.
export function multiplyAmount(amount: string, rate: string, digits: number): string {
  const a = toUnits(amount);
  const r = toUnits(rate);
  const product = a.units * r.units;
  const scale = a.scale + r.scale;
  if (scale <= digits) return fromUnits(product * BigInt(10) ** BigInt(digits - scale), digits);
  const divisor = BigInt(10) ** BigInt(scale - digits);
  const negative = product < BigInt(0);
  const abs = negative ? -product : product;
  let rounded = abs / divisor;
  if ((abs % divisor) * BigInt(2) >= divisor) rounded += BigInt(1);
  return fromUnits(negative ? -rounded : rounded, digits);
}

// Converts into `to`, rounded to that currency's minor unit (USD 2, JPY 0, BHD 3).
export function convert(amount: string, rate: string, to: string): string {
  return multiplyAmount(amount, rate, currencyFractionDigits(to));
}

export type CachedRate = { date: IsoDate; rate: string };
export type PickedRate = { rate: string; rateDate: IsoDate; approximate: boolean };

// The rate for `date`: that day's, else the latest within FX_FALLBACK_DAYS before it (flagged approximate).
export function pickRate(rates: CachedRate[], date: IsoDate): PickedRate | null {
  const earliest = addDays(date, -FX_FALLBACK_DAYS);
  const usable = rates
    .filter((r) => r.date <= date && r.date >= earliest)
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  const best = usable[0];
  if (!best) return null;
  return { rate: best.rate, rateDate: best.date, approximate: daysBetween(best.date, date) > 0 };
}

export const SAME_CURRENCY: PickedRate = { rate: "1", rateDate: "", approximate: false };
