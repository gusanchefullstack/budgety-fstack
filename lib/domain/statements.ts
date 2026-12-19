import { addMonths, type IsoDate } from "@/lib/domain/dates";
import { payorCategories, type AccountType } from "@/lib/domain/entities";
import { providerCategories } from "@/lib/domain/providers";
import { normalizeMerchant, matchProvider } from "@/lib/domain/receipts";

// F-19: what an import turns a statement into, before the user reviews it. Pure functions: parsing
// spreadsheets (the model only maps their columns), cleaning what the model read from a PDF, and staging
// (12-month cutoff, duplicates, matching accounts and entities).

// ── Reading values ───────────────────────────────────────────────────────────────────────────────────

// Cents, signed by how it is written: "-12.50", "(12.50)", "12.50-", "−12,50". Null when it isn't a number.
export function parseAmount(raw: string, decimal: "." | ","): number | null {
  let s = raw.trim();
  if (!s) return null;
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  s = s.replace(/[−–]/g, "-");
  if (s.endsWith("-")) {
    negative = !negative;
    s = s.slice(0, -1);
  }
  if (s.startsWith("+")) s = s.slice(1);
  if (s.startsWith("-")) {
    negative = !negative;
    s = s.slice(1);
  }
  // Currency symbols, codes and spaces around the number.
  s = s.replace(/[^\d.,'\s-]/g, "").trim();
  if (s.startsWith("-")) {
    negative = !negative;
    s = s.slice(1);
  }
  s = s.replace(/[\s']/g, "");
  s = decimal === "," ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const cents = Math.round(Number(s) * 100);
  if (!Number.isFinite(cents)) return null;
  return negative ? -cents : cents;
}

export const dateFormats = ["YYYY-MM-DD", "MM/DD/YYYY", "DD/MM/YYYY", "DD.MM.YYYY"] as const;
export type DateFormat = (typeof dateFormats)[number] | "other";

function isoOf(y: number, m: number, d: number): IsoDate | null {
  if (y < 100) y += y < 70 ? 2000 : 1900;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  if (y < 1990 || y > 2100) return null;
  return date.toISOString().slice(0, 10);
}

// A date in the given format (any of / . - as separators); ISO dates are read whatever the format says.
export function parseDate(raw: string, format: DateFormat): IsoDate | null {
  const s = raw.trim();
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/);
  if (iso) return isoOf(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const parts = s.match(/^(\d{1,4})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (!parts) return null;
  const [a, b, c] = [Number(parts[1]), Number(parts[2]), Number(parts[3])];
  if (parts[1]!.length === 4) return isoOf(a, b, c);
  if (format === "MM/DD/YYYY") return isoOf(c, a, b);
  if (format === "DD/MM/YYYY" || format === "DD.MM.YYYY") return isoOf(c, b, a);
  return null;
}

// ── Spreadsheets ─────────────────────────────────────────────────────────────────────────────────────

// RFC 4180-ish CSV: quoted cells with "" escapes and line breaks; the delimiter (, ; or tab) is the one
// the first line uses most. A leading BOM is dropped.
export function parseCsv(text: string): string[][] {
  const body = text.replace(/^\uFEFF/, "");
  const firstLine = body.split(/\r?\n/, 1)[0] ?? "";
  const counts = [",", ";", "\t"].map((d) => [d, firstLine.split(d).length - 1] as const);
  const delimiter = counts.reduce((best, cur) => (cur[1] > best[1] ? cur : best))[0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i]!;
    if (quoted) {
      if (ch === '"' && body[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell.trim() === "") {
      quoted = true;
      cell = "";
    } else if (ch === delimiter) {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && body[i + 1] === "\n") i++;
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell.trim());
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c !== ""));
}

// XLSX cells as read by the parser → the same strings a CSV would give (dates as ISO).
export function sheetCellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? "" : value.toISOString().slice(0, 10);
  return String(value).trim();
}

export type ColumnMapping = {
  hasHeader: boolean;
  dateColumn: number | null;
  dateFormat: DateFormat;
  descriptionColumn: number | null;
  amountColumn: number | null;
  withdrawalColumn: number | null;
  depositColumn: number | null;
  decimalSeparator: "." | ",";
  negativeAmountMeans: "money_out" | "money_in";
  currency: string | null;
};

// What the model sees of a spreadsheet: the first rows only (architecture § 7, ~3k tokens).
export const SAMPLE_ROWS = 9;
export function sampleText(rows: string[][]): string {
  return rows
    .slice(0, SAMPLE_ROWS)
    .map((r) => r.map((c) => c.slice(0, 80)).join(" | "))
    .join("\n");
}

export type ExtractedRow = {
  date: IsoDate;
  // Signed from the account holder's side: negative leaves the account.
  cents: number;
  description: string;
  counterparty: string | null;
  category: string | null;
  // F-20: Plaid's transaction id, kept through the review so a refresh can't import it twice.
  plaidId?: string;
};

export type Extracted = {
  account: {
    institution: string | null;
    last4: string | null;
    currency: string | null;
    kind: AccountType;
  } | null;
  openingCents: number | null;
  rows: ExtractedRow[];
  // Lines that look like transactions but couldn't be read (AC-19.7).
  unreadable: number;
  partial: boolean;
};

const cell = (row: string[], index: number | null) => (index === null ? "" : (row[index] ?? "").trim());

// Every row through the mapping. A row with neither a date nor an amount is a header or footer and is
// skipped; one with only one of them counts as unreadable.
// The day/month order the date column actually supports. The model's format label describes separators
// too (a Citi export writes 12-16-2026, which it may call "other"), so the label is only a hint: when it
// reads fewer dates than the other order would, the column decides. Ties keep the label, then month first.
export function resolveDateFormat(values: string[], hint: DateFormat): DateFormat {
  const reads = (f: DateFormat) => values.filter((v) => parseDate(v, f) !== null).length;
  const hinted = hint === "other" ? 0 : reads(hint);
  const monthFirst = reads("MM/DD/YYYY");
  const dayFirst = reads("DD/MM/YYYY");
  if (hint !== "other" && hinted >= monthFirst && hinted >= dayFirst) return hint;
  if (monthFirst === 0 && dayFirst === 0) return hint;
  return dayFirst > monthFirst ? "DD/MM/YYYY" : "MM/DD/YYYY";
}

export function applyMapping(
  rows: string[][],
  mapping: ColumnMapping,
): { rows: ExtractedRow[]; unreadable: number; dateFormat: DateFormat } {
  const body = rows.slice(mapping.hasHeader ? 1 : 0);
  const m: ColumnMapping =
    mapping.dateColumn === null
      ? mapping
      : {
          ...mapping,
          dateFormat: resolveDateFormat(
            body.map((r) => cell(r, mapping.dateColumn)),
            mapping.dateFormat,
          ),
        };
  const out: ExtractedRow[] = [];
  let unreadable = 0;
  const valid = (i: number | null) => i === null || (Number.isInteger(i) && i >= 0 && i < 100);
  if (
    m.dateColumn === null ||
    ![m.dateColumn, m.descriptionColumn, m.amountColumn, m.withdrawalColumn, m.depositColumn].every(valid) ||
    (m.amountColumn === null && m.withdrawalColumn === null && m.depositColumn === null)
  )
    return { rows: [], unreadable: body.length, dateFormat: m.dateFormat };
  for (const row of body) {
    const date = parseDate(cell(row, m.dateColumn), m.dateFormat);
    let cents: number | null;
    if (m.amountColumn !== null) {
      cents = parseAmount(cell(row, m.amountColumn), m.decimalSeparator);
      if (cents !== null && m.negativeAmountMeans === "money_in") cents = -cents;
    } else {
      const out_ = parseAmount(cell(row, m.withdrawalColumn), m.decimalSeparator);
      const in_ = parseAmount(cell(row, m.depositColumn), m.decimalSeparator);
      cents = out_ === null && in_ === null ? null : (in_ ? Math.abs(in_) : 0) - (out_ ? Math.abs(out_) : 0);
    }
    if (!date && (cents === null || cents === 0)) continue;
    if (!date || cents === null || cents === 0) {
      unreadable++;
      continue;
    }
    out.push({
      date,
      cents,
      description: cell(row, m.descriptionColumn).slice(0, 300),
      counterparty: null,
      category: null,
    });
  }
  return { rows: out, unreadable, dateFormat: m.dateFormat };
}

// ── PDFs ─────────────────────────────────────────────────────────────────────────────────────────────

export type RawStatement = {
  account: {
    institution: string | null;
    last4: string | null;
    currency: string | null;
    kind: string | null;
  } | null;
  openingBalance: string | null;
  closingBalance: string | null;
  transactions: {
    date: string | null;
    amount: string | null;
    description: string;
    counterparty: string | null;
    category?: string | null;
  }[];
};

const KINDS: AccountType[] = ["checking", "savings", "credit_card", "other"];
const currencyOf = (c: string | null | undefined) =>
  c && /^[A-Z]{3}$/.test(c.trim().toUpperCase()) ? c.trim().toUpperCase() : null;

export function cleanStatement(raw: RawStatement): Extracted {
  const rows: ExtractedRow[] = [];
  let unreadable = 0;
  for (const t of raw.transactions) {
    const date = t.date ? parseDate(t.date, "YYYY-MM-DD") : null;
    const cents = t.amount ? parseAmount(t.amount, ".") : null;
    if (!date || cents === null || cents === 0) {
      unreadable++;
      continue;
    }
    rows.push({
      date,
      cents,
      description: (t.description ?? "").replace(/\s+/g, " ").trim().slice(0, 300),
      counterparty: t.counterparty?.trim().slice(0, 100) || null,
      category: t.category ?? null,
    });
  }
  const a = raw.account;
  const kind = KINDS.find((k) => k === a?.kind) ?? "other";
  return {
    account: a
      ? {
          institution: a.institution?.trim().slice(0, 100) || null,
          last4: a.last4 && /^\d{4}$/.test(a.last4.trim()) ? a.last4.trim() : null,
          currency: currencyOf(a.currency),
          kind,
        }
      : null,
    openingCents: raw.openingBalance ? parseAmount(raw.openingBalance, ".") : null,
    rows,
    unreadable,
    partial: unreadable > 0,
  };
}

// A long PDF is read in chunks of pages (R-03): the account and opening balance come from the first chunk
// that has them; a chunk that failed makes the result partial.
export function mergeChunks(chunks: (Extracted | null)[]): Extracted {
  const ok = chunks.filter((c): c is Extracted => c !== null);
  return {
    account: ok.find((c) => c.account)?.account ?? null,
    openingCents: ok[0]?.openingCents ?? null,
    rows: ok.flatMap((c) => c.rows),
    unreadable: ok.reduce((sum, c) => sum + c.unreadable, 0),
    partial: ok.length < chunks.length || ok.some((c) => c.partial),
  };
}

export const PDF_PAGES_PER_CHUNK = 5;
export function pageChunks(pageCount: number, size = PDF_PAGES_PER_CHUNK): number[][] {
  const chunks: number[][] = [];
  for (let start = 0; start < pageCount; start += size)
    chunks.push(Array.from({ length: Math.min(size, pageCount - start) }, (_, i) => start + i));
  return chunks;
}

// ── Staging ──────────────────────────────────────────────────────────────────────────────────────────

// D-019: account + date + amount + description. The nth identical row in one file gets "#n", so two real
// coffees on one day both import, and importing the same file again flags every row.
export function normalizeDescription(description: string): string {
  return description
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
export function dedupeKey(date: IsoDate, cents: number, description: string): string {
  return `${date}|${cents}|${normalizeDescription(description)}`;
}
export function withOccurrences(keys: string[]): string[] {
  const seen = new Map<string, number>();
  return keys.map((key) => {
    const n = seen.get(key) ?? 0;
    seen.set(key, n + 1);
    return `${key}#${n}`;
  });
}

// AC-19.4: rows more than 12 months before the upload date are left out.
export function cutoffDate(uploadDate: IsoDate): IsoDate {
  return addMonths(uploadDate, -12);
}

type AccountLike = { id: string; name: string; institution: string; currency: string; type: string };

// An existing account matches when the currency is the same and either its name carries the last 4 digits
// or it is the only account at that institution in that currency.
export function matchAccount(
  detected: { institution: string | null; last4: string | null; currency: string },
  accounts: AccountLike[],
): AccountLike | null {
  const same = accounts.filter((a) => a.currency === detected.currency);
  if (detected.last4) {
    const byDigits = same.filter((a) => a.name.includes(detected.last4!));
    if (byDigits.length === 1) return byDigits[0]!;
  }
  if (!detected.institution) return null;
  const inst = normalizeMerchant(detected.institution);
  const byInstitution = same.filter((a) => normalizeMerchant(a.institution) === inst);
  if (byInstitution.length !== 1) return null;
  const only = byInstitution[0]!;
  // A different card or account at the same bank isn't this one.
  if (detected.last4 && /\d{4}/.test(only.name) && !only.name.includes(detected.last4)) return null;
  return only;
}

export function suggestedAccountName(
  detected: { institution: string | null; last4: string | null },
  fileName: string,
): string {
  if (detected.institution)
    return `${detected.institution}${detected.last4 ? ` ····${detected.last4}` : ""}`.slice(0, 100);
  return (
    fileName
      .replace(/\.(pdf|csv|xlsx)$/i, "")
      .replace(/[_-]+/g, " ")
      .trim()
      .slice(0, 100) || "Imported account"
  );
}

export type StagedEntity = {
  key: string;
  kind: "payor" | "provider";
  name: string;
  category: string;
  matchId: string | null;
  matchName: string | null;
  count: number;
};
export type StagedRow = {
  date: IsoDate;
  cents: number;
  description: string;
  entityKey: string | null;
  dedupeKey: string;
  duplicate: boolean;
  plaidId?: string;
};
export type Staged = { rows: StagedRow[]; entities: StagedEntity[]; tooOld: number };

export function categoryFor(kind: "payor" | "provider", suggested: string | null): string {
  const list: readonly string[] = kind === "payor" ? payorCategories : providerCategories;
  return suggested && list.includes(suggested) ? suggested : "other";
}

// Groups counterparties into candidate payors (money in) and providers (money out), matched to the user's
// own by name; flags duplicates against the keys already in the account (with their counts).
export function stage(
  extracted: Pick<Extracted, "rows">,
  ctx: {
    uploadDate: IsoDate;
    payors: { id: string; name: string }[];
    providers: { id: string; name: string }[];
    existingKeys: Set<string>;
  },
): Staged {
  const cutoff = cutoffDate(ctx.uploadDate);
  const recent = extracted.rows.filter((r) => r.date >= cutoff);
  const keys = withOccurrences(recent.map((r) => dedupeKey(r.date, r.cents, r.description)));
  const entities = new Map<string, StagedEntity & { categories: Map<string, number> }>();
  const rows = recent.map((r, i): StagedRow => {
    let entityKey: string | null = null;
    const name = r.counterparty?.trim();
    if (name && normalizeMerchant(name)) {
      const kind = r.cents > 0 ? "payor" : "provider";
      entityKey = `${kind}:${normalizeMerchant(name)}`;
      let e = entities.get(entityKey);
      if (!e) {
        const match = matchProvider(name, kind === "payor" ? ctx.payors : ctx.providers);
        e = {
          key: entityKey,
          kind,
          name,
          category: "other",
          matchId: match?.id ?? null,
          matchName: match?.name ?? null,
          count: 0,
          categories: new Map(),
        };
        entities.set(entityKey, e);
      }
      e.count++;
      const c = categoryFor(kind, r.category);
      e.categories.set(c, (e.categories.get(c) ?? 0) + 1);
    }
    return {
      date: r.date,
      cents: r.cents,
      description: r.description,
      entityKey,
      dedupeKey: keys[i]!,
      duplicate: ctx.existingKeys.has(keys[i]!),
      ...(r.plaidId ? { plaidId: r.plaidId } : {}),
    };
  });
  return {
    rows,
    tooOld: extracted.rows.length - recent.length,
    entities: [...entities.values()].map(({ categories, ...e }) => ({
      ...e,
      category: [...categories.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "other",
    })),
  };
}

// The keys of the transactions already in an account, numbered like withOccurrences, from their signed
// amounts in the account's currency.
export function existingKeys(rows: { date: IsoDate; cents: number; description: string }[]): Set<string> {
  return new Set(withOccurrences(rows.map((r) => dedupeKey(r.date, r.cents, r.description))));
}
