// C-04 bucket generation (spec rules 5–6, AC-13.8 – AC-13.12). Pure: dates are ISO strings and amounts are
// decimal strings, copied as-is (a bucket expects the full amount or 0, never a share: D-009).
import {
  addDays,
  addMonths,
  daysInMonth,
  isoOf,
  maxDate,
  minDate,
  parts,
  startOfWeek,
  within,
  type IsoDate,
} from "./dates";

export const frequencies = ["one_time", "weekly", "biweekly", "monthly", "yearly", "custom"] as const;
export type Frequency = (typeof frequencies)[number];

export const frequencyLabels: Record<Frequency, string> = {
  one_time: "One-time",
  weekly: "Weekly",
  biweekly: "Biweekly",
  monthly: "Monthly",
  yearly: "Yearly",
  custom: "Custom",
};

export const intervalUnits = ["day", "week", "month"] as const;
export type IntervalUnit = (typeof intervalUnits)[number];

export type ItemSchedule = {
  frequency: Frequency;
  amount: string;
  startDate: IsoDate;
  endDate: IsoDate;
  // one_time: the date. biweekly/custom: the first due date (D-088).
  expectedDate?: IsoDate | null;
  // weekly: 1 = Monday … 7 = Sunday.
  weekday?: number | null;
  // monthly and yearly.
  dayOfMonth?: number | null;
  // yearly.
  month?: number | null;
  // custom.
  intervalN?: number | null;
  intervalUnit?: IntervalUnit | null;
};

export type GeneratedBucket = {
  periodStart: IsoDate;
  periodEnd: IsoDate;
  expectedAmount: string;
  expectedDate: IsoDate | null;
};

const ZERO = "0";

function bucket(start: IsoDate, end: IsoDate, due: IsoDate | null, amount: string): GeneratedBucket {
  const hit = due !== null && within(due, start, end);
  return {
    periodStart: start,
    periodEnd: end,
    expectedAmount: hit ? amount : ZERO,
    expectedDate: hit ? due : null,
  };
}

function monthly(item: ItemSchedule): GeneratedBucket[] {
  const day = item.dayOfMonth ?? 1;
  const out: GeneratedBucket[] = [];
  let { year, month } = parts(item.startDate);
  for (;;) {
    const first = isoOf(year, month, 1);
    if (first > item.endDate) break;
    const last = isoOf(year, month, daysInMonth(year, month));
    const due = isoOf(year, month, Math.min(day, daysInMonth(year, month)));
    out.push(bucket(maxDate(first, item.startDate), minDate(last, item.endDate), due, item.amount));
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return out;
}

function weekly(item: ItemSchedule): GeneratedBucket[] {
  const weekday = item.weekday ?? 1;
  const out: GeneratedBucket[] = [];
  for (let monday = startOfWeek(item.startDate); monday <= item.endDate; monday = addDays(monday, 7)) {
    const sunday = addDays(monday, 6);
    const due = addDays(monday, weekday - 1);
    out.push(bucket(maxDate(monday, item.startDate), minDate(sunday, item.endDate), due, item.amount));
  }
  return out;
}

// The k-th occurrence from the anchor; months count from the anchor's day so a day 31 survives February.
function occurrence(anchor: IsoDate, k: number, n: number, unit: IntervalUnit): IsoDate {
  if (unit === "month") return addMonths(anchor, k * n, parts(anchor).day);
  return addDays(anchor, k * n * (unit === "week" ? 7 : 1));
}

function repeating(item: ItemSchedule, n: number, unit: IntervalUnit): GeneratedBucket[] {
  const anchor = item.expectedDate ?? item.startDate;
  // First occurrence on or after the item's start.
  let k = 0;
  if (anchor < item.startDate) {
    while (occurrence(anchor, k, n, unit) < item.startDate) k += 1;
  }
  let current = occurrence(anchor, k, n, unit);
  const out: GeneratedBucket[] = [];
  if (current > item.startDate) {
    out.push(bucket(item.startDate, minDate(addDays(current, -1), item.endDate), null, item.amount));
  }
  while (current <= item.endDate) {
    const next = occurrence(anchor, k + 1, n, unit);
    out.push(bucket(current, minDate(addDays(next, -1), item.endDate), current, item.amount));
    k += 1;
    current = next;
  }
  return out;
}

function yearlyDue(item: ItemSchedule): IsoDate | null {
  const month = item.month ?? 1;
  const day = item.dayOfMonth ?? 1;
  for (let year = parts(item.startDate).year; year <= parts(item.endDate).year; year += 1) {
    const due = isoOf(year, month, Math.min(day, daysInMonth(year, month)));
    if (within(due, item.startDate, item.endDate)) return due;
  }
  return null;
}

export function generateBuckets(item: ItemSchedule): GeneratedBucket[] {
  if (item.endDate < item.startDate) return [];
  switch (item.frequency) {
    case "monthly":
      return monthly(item);
    case "weekly":
      return weekly(item);
    case "biweekly":
      return repeating(item, 2, "week");
    case "custom":
      return repeating(item, Math.max(1, item.intervalN ?? 1), item.intervalUnit ?? "month");
    case "yearly":
      return [bucket(item.startDate, item.endDate, yearlyDue(item), item.amount)];
    case "one_time":
      return [bucket(item.startDate, item.endDate, item.expectedDate ?? null, item.amount)];
  }
}

// Exact decimal sum of amount strings (4 decimal places, like numeric(20,4)).
export function sumAmounts(amounts: string[]): string {
  const SCALE = BigInt(10_000);
  const ZERO_UNITS = BigInt(0);
  const total = amounts.reduce((acc, value) => {
    const negative = value.trim().startsWith("-");
    const [whole = "0", fraction = ""] = value.trim().replace(/^[-+]/, "").split(".");
    const units = BigInt(whole || "0") * SCALE + BigInt((fraction + "0000").slice(0, 4));
    return acc + (negative ? -units : units);
  }, ZERO_UNITS);
  const negative = total < ZERO_UNITS;
  const abs = negative ? -total : total;
  const fraction = (abs % SCALE).toString().padStart(4, "0").replace(/0+$/, "");
  return `${negative ? "-" : ""}${abs / SCALE}${fraction ? `.${fraction}` : ""}`;
}

// Where a transaction dated `date` lands among an item's buckets (AC-13.14: allocations follow their date).
export function bucketFor<T extends { periodStart: IsoDate; periodEnd: IsoDate }>(
  buckets: T[],
  date: IsoDate,
): T | undefined {
  return buckets.find((b) => within(date, b.periodStart, b.periodEnd));
}
