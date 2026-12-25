import type { BrandDetails, BrandItem } from "@/lib/domain/brandDetails";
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
  return parseMarkedAmount(raw, decimal).cents;
}

// As parseAmount, and says whether a CR/DR marker set the sign ("12.50 CR", "DR 12.50"). A marker is
// absolute, from the account holder's side: CR is money in, DR is money out, on checking and card
// statements alike, so no column-wide sign convention may flip it afterwards.
export function parseMarkedAmount(
  raw: string,
  decimal: "." | ",",
): { cents: number | null; marked: boolean } {
  const trimmed = raw.trim();
  const marker = trimmed.match(/^(?:(CR|DR)\.?\s+)?(.*?)(?:\s*(CR|DR)\.?)?$/i);
  const word = (marker?.[1] ?? marker?.[3])?.toUpperCase();
  if (word && marker) {
    const cents = parseUnmarked(marker[2]!, decimal);
    if (cents === null) return { cents: null, marked: false };
    return { cents: word === "CR" ? Math.abs(cents) : -Math.abs(cents), marked: true };
  }
  return { cents: parseUnmarked(trimmed, decimal), marked: false };
}

function parseUnmarked(raw: string, decimal: "." | ","): number | null {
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

// A date in the given format (any of / . - as separators). ISO, compact and month-name dates are read
// whatever the format says.
// Month names and abbreviations (English, Spanish, German), by their first three letters.
const MONTHS: Record<string, number> = {
  jan: 1,
  ene: 1,
  jän: 1,
  feb: 2,
  mar: 3,
  mär: 3,
  apr: 4,
  abr: 4,
  may: 5,
  mai: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  ago: 8,
  sep: 9,
  set: 9,
  oct: 10,
  okt: 10,
  nov: 11,
  dec: 12,
  dic: 12,
  dez: 12,
};
const MONTH_NAMES = new Set([
  "january",
  "february",
  "march",
  "april",
  "june",
  "july",
  "august",
  "september",
  "sept",
  "october",
  "november",
  "december",
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "setiembre",
  "octubre",
  "noviembre",
  "diciembre",
  "januar",
  "jänner",
  "februar",
  "märz",
  "juni",
  "juli",
  "oktober",
  "dezember",
]);
// Only a month's full name or its three-letter abbreviation: "Main" or "Marriott" are not months.
const monthOf = (word: string) => {
  const w = word.toLowerCase();
  if (w.length !== 3 && !MONTH_NAMES.has(w)) return null;
  return MONTHS[w.slice(0, 3)] ?? null;
};

// Dates that say which part is the month on their own: "20261216", "16 Dec 2026", "16-Dec-26",
// "Dec 16, 2026", "December 16th 2026", "16 de diciembre de 2026", "16. Dez. 2026".
function unambiguousDate(s: string): IsoDate | null {
  const compact = s.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (compact) return isoOf(Number(compact[1]), Number(compact[2]), Number(compact[3]));
  const t = s
    .replace(/\bde\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  const dayFirst = t.match(/^(\d{1,2})\.?[\s/-]*([A-Za-zÀ-ÿ]{3,})\.?[\s/,-]*(\d{2,4})$/);
  if (dayFirst) {
    const month = monthOf(dayFirst[2]!);
    return month ? isoOf(Number(dayFirst[3]), month, Number(dayFirst[1])) : null;
  }
  const monthFirst = t.match(/^([A-Za-zÀ-ÿ]{3,})\.?[\s-]*(\d{1,2})(?:st|nd|rd|th)?,?[\s-]*(\d{2,4})$/);
  if (monthFirst) {
    const month = monthOf(monthFirst[1]!);
    return month ? isoOf(Number(monthFirst[3]), month, Number(monthFirst[2])) : null;
  }
  return null;
}

export function parseDate(raw: string, format: DateFormat): IsoDate | null {
  const s = raw.trim();
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/);
  if (iso) return isoOf(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const named = unambiguousDate(s);
  if (named) return named;
  const parts = s.match(/^(\d{1,4})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (!parts) return null;
  const [a, b, c] = [Number(parts[1]), Number(parts[2]), Number(parts[3])];
  if (parts[1]!.length === 4) return isoOf(a, b, c);
  if (format === "MM/DD/YYYY") return isoOf(c, a, b);
  if (format === "DD/MM/YYYY" || format === "DD.MM.YYYY") return isoOf(c, b, a);
  return null;
}

// ── Spreadsheets ─────────────────────────────────────────────────────────────────────────────────────

// A CSV's text: UTF-8, or Latin-1 when it isn't valid UTF-8 (many European bank exports).
export function decodeText(bytes: Uint8Array): string {
  const utf8 = new TextDecoder("utf-8").decode(bytes);
  return utf8.includes("\uFFFD") ? new TextDecoder("latin1").decode(bytes) : utf8;
}

// RFC 4180-ish CSV: quoted cells with "" escapes and line breaks; the delimiter (, ; or tab) is the one
// the first lines use most (not only the first: some banks put a one-cell title above the table). A
// leading BOM is dropped.
export function parseCsv(text: string): string[][] {
  const body = text.replace(/^\uFEFF/, "");
  const firstLines = body
    .split(/\r?\n/, 12)
    .filter((l) => l.trim() !== "")
    .slice(0, 10);
  const counts = [",", ";", "\t"].map(
    (d) => [d, firstLines.reduce((n, line) => n + line.split(d).length - 1, 0)] as const,
  );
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
  // A column saying which way an unsigned amount goes ("DR"/"CR", "Debit"/"Credit"), or null.
  typeColumn: number | null;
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

const anyDate = (value: string) => parseDate(value, "MM/DD/YYYY") ?? parseDate(value, "DD/MM/YYYY") ?? null;
const looksLikeTransaction = (row: string[]) => {
  const dateAt = row.findIndex((c) => anyDate(c) !== null);
  return (
    dateAt >= 0 &&
    row.filter((c) => c !== "").length >= 2 &&
    row.some((c, i) => i !== dateAt && /\d/.test(c) && parseAmount(c, ".") !== null)
  );
};

// Some exports put an account summary above the table (Bank of America, many European banks). The
// table starts at the header just above the first two transaction-like rows in a row, or at the first
// such row when there is no header; everything above it is dropped before the model sees the file.
export function tableRows(rows: string[][]): string[][] {
  for (let i = 0; i < rows.length; i++) {
    if (!looksLikeTransaction(rows[i]!)) continue;
    if (i + 1 < rows.length && !looksLikeTransaction(rows[i + 1]!)) continue;
    const above = rows[i - 1];
    const start = above && above.filter((c) => c !== "").length >= 2 ? i - 1 : i;
    return rows.slice(start);
  }
  return rows;
}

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

// The decimal separator the amounts actually use. "-54,10" read with "." is -5410.00, a plausible
// 100× error, so the label is only a hint: a column of 1.234,56 / 54,10 amounts means comma, a column
// of 1,234.56 / 54.10 means point, and the label decides only when nothing shows which.
export function resolveDecimalSeparator(values: string[], hint: "." | ","): "." | "," {
  let comma = 0;
  let point = 0;
  for (const raw of values) {
    const v = raw.replace(/\s?(CR|DR)\.?$/i, "").trim();
    if (/\d,\d{1,2}\)?-?$/.test(v) && !/\d\.\d{1,2}\)?-?$/.test(v)) comma++;
    else if (/\d\.\d{1,2}\)?-?$/.test(v)) point++;
  }
  if (comma === point) return hint;
  return comma > point ? "," : ".";
}

// Type cells that give an unsigned amount its direction, from the account holder's side.
const TYPE_IN = /^(cr|credit|deposit|in|money in|paid in|abono|haber|ingreso|gutschrift|haben)\.?$/i;
const TYPE_OUT =
  /^(dr|debit|withdrawal|out|money out|paid out|cargo|debe|egreso|lastschrift|soll|purchase|sale|fee|charge)\.?$/i;
export function typeDirection(raw: string): 1 | -1 | null {
  const s = raw.trim();
  if (TYPE_IN.test(s)) return 1;
  if (TYPE_OUT.test(s)) return -1;
  return null;
}

// Why a file read no transaction at all, for the message the user sees (no contents in logs).
export type MappingFailure = "columns" | "dates" | "amounts" | "rows";

// Every row through the mapping. A row with neither a date nor an amount is a header, title or footer
// and is skipped (so a wrong hasHeader loses nothing); one with only one of them counts as unreadable.
// What the data shows beats the model's labels: the date order comes from the column, a CR/DR marker
// sets its own sign, and a type column is ignored when the amounts are already signed.
export function applyMapping(
  rows: string[][],
  mapping: ColumnMapping,
): {
  rows: ExtractedRow[];
  unreadable: number;
  dateFormat: DateFormat;
  failure: MappingFailure | null;
} {
  const m: ColumnMapping = { ...mapping, typeColumn: mapping.typeColumn ?? null };
  const valid = (i: number | null) => i === null || (Number.isInteger(i) && i >= 0 && i < 100);
  if (
    m.dateColumn === null ||
    ![
      m.dateColumn,
      m.descriptionColumn,
      m.amountColumn,
      m.withdrawalColumn,
      m.depositColumn,
      m.typeColumn,
    ].every(valid) ||
    (m.amountColumn === null && m.withdrawalColumn === null && m.depositColumn === null)
  )
    return {
      rows: [],
      unreadable: Math.max(0, rows.length - (m.hasHeader ? 1 : 0)),
      dateFormat: m.dateFormat,
      failure: "columns",
    };
  m.dateFormat = resolveDateFormat(
    rows.map((r) => cell(r, m.dateColumn)),
    m.dateFormat,
  );
  const amountColumns = [m.amountColumn, m.withdrawalColumn, m.depositColumn].filter(
    (i): i is number => i !== null,
  );
  m.decimalSeparator = resolveDecimalSeparator(
    rows.flatMap((r) => amountColumns.map((i) => cell(r, i))),
    m.decimalSeparator,
  );
  const signed =
    m.amountColumn !== null &&
    rows.some((r) => {
      const { cents, marked } = parseMarkedAmount(cell(r, m.amountColumn), m.decimalSeparator);
      return !marked && cents !== null && cents < 0;
    });
  // When a column marks only one direction ("450.00 CR" next to plain "450.00"), the plain amounts are
  // the other direction, whatever the model said about negatives.
  const markers = { CR: 0, DR: 0 };
  if (m.amountColumn !== null)
    for (const r of rows) {
      const marker = cell(r, m.amountColumn).match(/(?:^|[\d\s.])(CR|DR)\.?$|^(CR|DR)\.?\s/i);
      const word = (marker?.[1] ?? marker?.[2])?.toUpperCase() as "CR" | "DR" | undefined;
      if (word) markers[word]++;
    }
  const unmarkedSign: 1 | -1 | null =
    markers.CR > 0 && markers.DR === 0 ? -1 : markers.DR > 0 && markers.CR === 0 ? 1 : null;
  // A type column counts only when its cells are mostly debit/credit words: a category or status
  // column picked by mistake would otherwise make every row unreadable.
  const typeCells = rows
    .filter((r) => parseDate(cell(r, m.dateColumn), m.dateFormat) !== null)
    .map((r) => cell(r, m.typeColumn))
    .filter((c) => c !== "");
  const typeWords = typeCells.filter((c) => typeDirection(c) !== null).length;
  const useType =
    m.typeColumn !== null &&
    m.amountColumn !== null &&
    !signed &&
    typeCells.length > 0 &&
    typeWords >= 0.8 * typeCells.length;

  const out: ExtractedRow[] = [];
  let unreadable = 0;
  let datesRead = 0;
  let amountsRead = 0;
  for (const row of rows) {
    const date = parseDate(cell(row, m.dateColumn), m.dateFormat);
    let cents: number | null;
    if (m.amountColumn !== null) {
      const amount = parseMarkedAmount(cell(row, m.amountColumn), m.decimalSeparator);
      cents = amount.cents;
      if (cents !== null && !amount.marked) {
        if (useType) {
          const direction = typeDirection(cell(row, m.typeColumn));
          // An unknown type never gets a guessed sign: wrong signs look plausible in the review.
          cents = direction === null ? null : direction * Math.abs(cents);
        } else if (unmarkedSign !== null) cents = unmarkedSign * Math.abs(cents);
        else if (m.negativeAmountMeans === "money_in") cents = -cents;
      }
    } else {
      const outAmount = parseMarkedAmount(cell(row, m.withdrawalColumn), m.decimalSeparator);
      const inAmount = parseMarkedAmount(cell(row, m.depositColumn), m.decimalSeparator);
      const value = (a: { cents: number | null; marked: boolean }, sign: 1 | -1) =>
        a.cents === null ? 0 : a.marked ? a.cents : sign * Math.abs(a.cents);
      cents =
        outAmount.cents === null && inAmount.cents === null
          ? null
          : value(inAmount, 1) + value(outAmount, -1);
    }
    if (date) datesRead++;
    if (cents !== null && cents !== 0) amountsRead++;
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
  const failure: MappingFailure | null =
    out.length > 0 ? null : datesRead === 0 ? "dates" : amountsRead === 0 ? "amounts" : "rows";
  return { rows: out, unreadable, dateFormat: m.dateFormat, failure };
}

// What the user reads under "We couldn't read this file" when a spreadsheet gave no transaction.
export function mappingFailureDetail(
  failure: MappingFailure,
  header: string[] | null,
  mapping: ColumnMapping,
): string {
  const named = (index: number | null, fallback: string) => {
    const name = index === null ? "" : (header?.[index] ?? "").trim();
    return name ? `the "${name.slice(0, 40)}" column` : fallback;
  };
  switch (failure) {
    case "columns":
      return "We couldn't tell which columns hold the dates and the amounts.";
    case "dates":
      return `We couldn't read the dates in ${named(mapping.dateColumn, "the date column")}.`;
    case "amounts":
      return `We couldn't read the amounts in ${named(
        mapping.amountColumn ?? mapping.withdrawalColumn ?? mapping.depositColumn,
        "the amount column",
      )}.`;
    case "rows":
      return "We found dates and amounts, but never on the same line.";
  }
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
// or it is the only account at that institution in that currency. A card is never a bank account at the same
// bank (`kind`, when both are known): statements of both are often uploaded together.
export function matchAccount(
  detected: { institution: string | null; last4: string | null; currency: string; kind?: AccountType },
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
  const known = detected.kind && detected.kind !== "other" && only.type !== "other";
  if (known && (detected.kind === "credit_card") !== (only.type === "credit_card")) return null;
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
  // D-134: suggested for a new one; absent when there is nothing to add.
  details?: BrandDetails;
  // AG-07 answered for it, even if it found nothing.
  detailsChecked?: boolean;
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

// D-134: the new payors and providers of a staged import, each with its distinct lines, for AG-07.
export function newEntityItems(staged: Staged): (BrandItem & { key: string })[] {
  const lines = new Map<string, Set<string>>();
  for (const r of staged.rows)
    if (r.entityKey) lines.set(r.entityKey, (lines.get(r.entityKey) ?? new Set()).add(r.description));
  return staged.entities
    .filter((e) => !e.matchId)
    .map((e) => ({
      key: e.key,
      kind: e.kind,
      name: e.name,
      category: e.category,
      descriptions: [...(lines.get(e.key) ?? [])],
    }));
}

// The keys of the transactions already in an account, numbered like withOccurrences, from their signed
// amounts in the account's currency.
export function existingKeys(rows: { date: IsoDate; cents: number; description: string }[]): Set<string> {
  return new Set(withOccurrences(rows.map((r) => dedupeKey(r.date, r.cents, r.description))));
}
