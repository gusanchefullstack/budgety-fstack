// F-17 receipt rules (AC-17.1 – AC-17.3, D-096): accepted files, the extracted fields, and matching the
// merchant to one of the user's providers. Pure.
import { isValidCurrency } from "./entities";
import { isIsoDate, type IsoDate } from "./dates";

export const RECEIPT_MAX_BYTES = 10 * 1024 * 1024;
export const RECEIPT_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"] as const;
export const RECEIPT_ACCEPT = "image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif";
export const RECEIPT_FILE_MESSAGE = "Upload a JPG, PNG or HEIC photo up to 10 MB";

// Browsers often leave HEIC files untyped, so the extension decides when the type is empty.
export function receiptType(type: string, name: string): (typeof RECEIPT_TYPES)[number] | null {
  const lower = type.toLowerCase();
  const known = RECEIPT_TYPES.find((t) => t === lower);
  if (known) return known;
  if (lower === "image/jpg") return "image/jpeg";
  if (!lower || lower === "application/octet-stream") {
    if (/\.(heic|heif)$/i.test(name)) return "image/heic";
    if (/\.jpe?g$/i.test(name)) return "image/jpeg";
    if (/\.png$/i.test(name)) return "image/png";
  }
  return null;
}

export function validateReceipt(type: string, name: string, size: number): string | null {
  if (!receiptType(type, name)) return RECEIPT_FILE_MESSAGE;
  if (size <= 0 || size > RECEIPT_MAX_BYTES) return RECEIPT_FILE_MESSAGE;
  return null;
}

// What AG-07 returns for a receipt; every field may be missing on a poor photo.
export type ReceiptFields = {
  date: IsoDate | null;
  total: string | null;
  currency: string | null;
  merchant: string | null;
};

export type ReceiptScanResult =
  | {
      ok: true;
      fields: ReceiptFields;
      // AC-17.2: the matched provider, or the merchant name to offer "Create provider <name>".
      provider: { id: string; name: string } | null;
      createProviderName: string | null;
    }
  | { ok: false; error: string };

// Cleans what the model returned: wrong formats become null rather than a wrong pre-fill.
export function cleanReceiptFields(raw: {
  date?: string | null;
  total?: string | number | null;
  currency?: string | null;
  merchant?: string | null;
}): ReceiptFields {
  const date = raw.date && isIsoDate(raw.date) ? raw.date : null;
  const totalText =
    raw.total === null || raw.total === undefined ? "" : String(raw.total).replace(/[\s,]/g, "");
  const total = /^\d+(\.\d{1,4})?$/.test(totalText) && Number(totalText) > 0 ? totalText : null;
  const code = raw.currency?.trim().toUpperCase() ?? "";
  const currency = isValidCurrency(code) ? code : null;
  const merchant = raw.merchant?.trim().slice(0, 120) || null;
  return { date, total, currency, merchant };
}

// A receipt with neither a total nor a merchant is unreadable (AC-17.3).
export function isReadable(fields: ReceiptFields): boolean {
  return fields.total !== null || fields.merchant !== null;
}

const SUFFIXES = /\b(inc|llc|ltd|corp|co|sa|sas|gmbh|plc|store|shop)\b/g;

export function normalizeMerchant(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/#\s*\d+/g, " ")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(SUFFIXES, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// AC-17.2: exact match on the normalized name first, then a single provider whose name contains the
// merchant's (or the other way round, 4+ characters). Ambiguous or no match → null.
export function matchProvider<T extends { id: string; name: string }>(
  merchant: string,
  providers: T[],
): T | null {
  const target = normalizeMerchant(merchant);
  if (!target) return null;
  const normalized = providers.map((p) => ({ provider: p, name: normalizeMerchant(p.name) }));
  const exact = normalized.filter((p) => p.name === target);
  if (exact.length === 1) return exact[0]!.provider;
  if (exact.length > 1) return null;
  const partial = normalized.filter(
    (p) => p.name.length >= 4 && target.length >= 4 && (p.name.includes(target) || target.includes(p.name)),
  );
  return partial.length === 1 ? partial[0]!.provider : null;
}

// D-096 / D-055: a receipt waits in private Blob under the user's prefix only until it's read.
export const RECEIPT_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heic",
};

export function receiptPrefix(env: string, userId: string): string {
  return `${env}/users/${userId}/receipts/`;
}

// The only pathnames the server reads back: this user's receipts folder, one plain file name.
export function isOwnReceiptPath(pathname: string, prefix: string): boolean {
  if (!pathname.startsWith(prefix)) return false;
  return /^[a-z0-9-]{8,64}\.(jpg|png|webp|heic)$/.test(pathname.slice(prefix.length));
}

export function mediaTypeOfPath(pathname: string): string {
  if (pathname.endsWith(".png")) return "image/png";
  if (pathname.endsWith(".webp")) return "image/webp";
  if (pathname.endsWith(".heic")) return "image/heic";
  return "image/jpeg";
}
