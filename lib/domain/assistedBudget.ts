import type { Frequency } from "@/lib/domain/buckets";
import type { IsoDate } from "@/lib/domain/dates";

// F-14 Assisted budgets: one suggested item per payor/provider seen in the last ≤ 12 months of confirmed
// income and expenses (AC-14.1), grouped into categories named after the entity's category (D-103).
// Payments seen once are listed apart and left out unless the user ticks them.

export type AssistedFrequency = Extract<Frequency, "weekly" | "biweekly" | "monthly" | "yearly" | "one_time">;
export const assistedFrequencies: AssistedFrequency[] = [
  "weekly",
  "biweekly",
  "monthly",
  "yearly",
  "one_time",
];

export type AssistedLine = {
  id: string;
  kind: "income" | "expense";
  entity: { kind: "payor" | "provider"; id: string; name: string };
  // The budget category the line goes in: the entity's category label.
  category: string;
  frequency: AssistedFrequency;
  // Median of the amounts seen, as a plain decimal in the budget's base currency.
  amount: string;
  occurrences: number;
  lastDate: IsoDate;
};

export type AssistedDraft = {
  // The currency the amounts are in: the one most of the history is in.
  currency: string;
  // Months of history the suggestion looked at (≤ 12).
  months: number;
  recurring: AssistedLine[];
  onceOnly: AssistedLine[];
};

// ── Inference (AC-14.1) ──────────────────────────────────────────────────────────────────────────────

export type HistoryRow = {
  kind: "income" | "expense";
  date: IsoDate;
  // In the draft's currency, as a positive decimal.
  amount: string;
  entity: { kind: "payor" | "provider"; id: string; name: string };
  category: string;
};

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

const DAY = 86_400_000;
const daysApart = (a: IsoDate, b: IsoDate) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

// The usual gap between payments → how often. Gaps between 46 and 120 days (quarterly) round to monthly
// per spec's frequency list; the user can change it.
export function inferFrequency(dates: IsoDate[]): AssistedFrequency {
  const sorted = [...new Set(dates)].sort();
  if (sorted.length < 2) return "one_time";
  const gaps = sorted.slice(1).map((d, i) => daysApart(sorted[i]!, d));
  const gap = median(gaps);
  if (gap <= 10) return "weekly";
  if (gap <= 21) return "biweekly";
  if (gap <= 120) return "monthly";
  return "yearly";
}

export function monthsOfHistory(earliest: IsoDate | null, today: IsoDate): number {
  if (!earliest) return 0;
  return Math.min(12, Math.max(1, Math.ceil(daysApart(earliest, today) / 30.44)));
}

export function inferAssisted(rows: HistoryRow[], today: IsoDate, currency: string): AssistedDraft {
  const byEntity = new Map<string, HistoryRow[]>();
  for (const row of rows) {
    const key = `${row.kind}:${row.entity.kind}:${row.entity.id}`;
    byEntity.set(key, [...(byEntity.get(key) ?? []), row]);
  }
  const lines: AssistedLine[] = [...byEntity.entries()].map(([key, group]) => {
    const dates = group.map((r) => r.date).sort();
    const cents = median(group.map((r) => Math.round(Number(r.amount) * 100)));
    return {
      id: key,
      kind: group[0]!.kind,
      entity: group[0]!.entity,
      category: group[0]!.category,
      frequency: inferFrequency(dates),
      amount: (Math.round(cents) / 100).toFixed(2),
      occurrences: group.length,
      lastDate: dates[dates.length - 1]!,
    };
  });
  const byName = (a: AssistedLine, b: AssistedLine) => a.entity.name.localeCompare(b.entity.name);
  return {
    currency,
    months: monthsOfHistory(rows.map((r) => r.date).sort()[0] ?? null, today),
    recurring: lines.filter((l) => l.frequency !== "one_time").sort(byName),
    onceOnly: lines.filter((l) => l.frequency === "one_time").sort(byName),
  };
}

// ── From a line to a budget item's schedule ─────────────────────────────────────────────────────────

export type AssistedSchedule = {
  frequency: AssistedFrequency;
  expectedDate: IsoDate | null;
  weekday: number | null;
  dayOfMonth: number | null;
  month: number | null;
};

const shift = (date: IsoDate, days: number) =>
  new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);

// The schedule keeps the day the payments were last made on: its weekday, day of the month or date.
// One-time and biweekly lines need a date inside the budget: the same pattern carried forward, or the
// budget's start when it doesn't land inside.
export function scheduleFor(
  frequency: AssistedFrequency,
  lastDate: IsoDate,
  budget: { startDate: IsoDate; endDate: IsoDate },
): AssistedSchedule {
  const base = { frequency, expectedDate: null, weekday: null, dayOfMonth: null, month: null };
  const [y, m, d] = lastDate.split("-").map(Number) as [number, number, number];
  switch (frequency) {
    case "weekly":
      return { ...base, weekday: ((new Date(Date.parse(lastDate)).getUTCDay() + 6) % 7) + 1 };
    case "monthly":
      return { ...base, dayOfMonth: d };
    case "yearly":
      return { ...base, month: m, dayOfMonth: d };
    case "biweekly": {
      let date = lastDate;
      if (date < budget.startDate) {
        const steps = Math.ceil(daysApart(date, budget.startDate) / 14);
        date = shift(date, steps * 14);
      }
      return { ...base, expectedDate: date <= budget.endDate ? date : budget.startDate };
    }
    case "one_time": {
      let date = lastDate;
      for (let year = y; date < budget.startDate && year < y + 5;) {
        year++;
        date = `${year}-${String(m).padStart(2, "0")}-${String(Math.min(d, 28)).padStart(2, "0")}`;
      }
      return {
        ...base,
        expectedDate: date >= budget.startDate && date <= budget.endDate ? date : budget.startDate,
      };
    }
  }
}

// ── Reading the kept lines back (AC-14.2) ───────────────────────────────────────────────────────────

export type KeptLine = {
  line: AssistedLine;
  frequency: AssistedFrequency;
  amount: string;
  schedule: AssistedSchedule;
};

// AC-14.3
export const NO_HISTORY = "Import or record transactions first";

export const ASSISTED_MESSAGES = {
  noLines: "Keep at least one suggested line, or choose Manual",
  amount: (name: string) => `Enter an amount above 0 for ${name}`,
  currency: (currency: string) =>
    `The suggested amounts are in ${currency}. Keep ${currency} as the base currency, or choose Manual`,
} as const;

// The ticked lines, with what the user changed, checked against the suggestion recomputed on the server
// (a line id the server didn't suggest is ignored).
export function readAssistedLines(
  form: { get(key: string): unknown; getAll(key: string): unknown[] },
  draft: AssistedDraft,
  budget: { startDate: IsoDate; endDate: IsoDate; baseCurrency: string },
): { ok: true; lines: KeptLine[] } | { ok: false; error: string } {
  if (budget.baseCurrency !== draft.currency)
    return { ok: false, error: ASSISTED_MESSAGES.currency(draft.currency) };
  const byId = new Map([...draft.recurring, ...draft.onceOnly].map((l) => [l.id, l]));
  const kept: KeptLine[] = [];
  for (const id of new Set(form.getAll("line").map(String))) {
    const line = byId.get(id);
    if (!line) continue;
    const rawFrequency = String(form.get(`line-frequency-${id}`) ?? line.frequency);
    const frequency = (assistedFrequencies as string[]).includes(rawFrequency)
      ? (rawFrequency as AssistedFrequency)
      : line.frequency;
    const amount = String(form.get(`line-amount-${id}`) ?? line.amount)
      .trim()
      .replace(",", ".");
    if (!/^\d{1,13}(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0)
      return { ok: false, error: ASSISTED_MESSAGES.amount(line.entity.name) };
    kept.push({
      line,
      frequency,
      amount: Number(amount).toFixed(2),
      schedule: scheduleFor(frequency, line.lastDate, budget),
    });
  }
  if (kept.length === 0) return { ok: false, error: ASSISTED_MESSAGES.noLines };
  return { ok: true, lines: kept };
}
