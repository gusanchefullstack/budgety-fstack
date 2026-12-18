// F-09 – F-11: shared rules for accounts, payors and providers (pure, no I/O).

export const accountTypes = ["checking", "savings", "credit_card", "brokerage", "cash", "other"] as const;
export type AccountType = (typeof accountTypes)[number];
export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  checking: "Checking",
  savings: "Savings",
  credit_card: "Credit card",
  brokerage: "Brokerage",
  cash: "Cash",
  other: "Other",
};

export const accountSources = ["manual", "statement", "plaid"] as const;
export type AccountSource = (typeof accountSources)[number];

export const payorCategories = ["employer", "tenant", "dividends", "government", "other"] as const;
export type PayorCategory = (typeof payorCategories)[number];
export const PAYOR_CATEGORY_LABELS: Record<PayorCategory, string> = {
  employer: "Employer",
  tenant: "Tenant / lessee",
  dividends: "Dividends / investments",
  government: "Government",
  other: "Other",
};

export type EntityKind = "account" | "payor" | "provider";

// AC-09.3 / AC-10.3 / AC-11.3: the exact messages when a delete is blocked by transactions.
export const HAS_TRANSACTIONS_MESSAGE: Record<EntityKind, string> = {
  account: "This account has transactions. Archive it instead",
  payor: "This payor has transactions. Archive it instead",
  provider: "This provider has transactions. Archive it instead",
};

export const CURRENCY_REQUIRED = "Currency is required";
export const CATEGORY_REQUIRED = "Category is required";

// ISO 4217 codes that Intl.supportedValuesOf leaves out: precious metals, SDR and fund/unit codes.
// (XTS "testing" and XXX "no currency" are deliberately not offered.)
const ISO_4217_EXTRA = [
  "BOV",
  "CHE",
  "CHW",
  "CLF",
  "COU",
  "MXV",
  "USN",
  "UYI",
  "UYW",
  "XAG",
  "XAU",
  "XBA",
  "XBB",
  "XBC",
  "XBD",
  "XDR",
  "XPD",
  "XPT",
  "XSU",
  "XUA",
];

// D-006: any ISO 4217 code. Built on the server and passed to the browser, so both use the same list.
export function allCurrencies(): string[] {
  return [...new Set([...Intl.supportedValuesOf("currency"), ...ISO_4217_EXTRA])].sort();
}

export function isValidCurrency(code: string): boolean {
  return /^[A-Z]{3}$/.test(code) && allCurrencies().includes(code);
}

export function currencyName(code: string, locale = "en"): string {
  return new Intl.DisplayNames([locale], { type: "currency" }).of(code) ?? code;
}

export function currencyFractionDigits(code: string): number {
  return (
    new Intl.NumberFormat("en", { style: "currency", currency: code }).resolvedOptions()
      .maximumFractionDigits ?? 2
  );
}

// ISO 3166-1 alpha-2 regions that Intl can name (the "ZZ" unknown region and non-country codes are skipped).
export function allCountries(locale = "en"): { code: string; name: string }[] {
  const names = new Intl.DisplayNames([locale], { type: "region" });
  const result: { code: string; name: string }[] = [];
  for (let first = 65; first <= 90; first += 1) {
    for (let second = 65; second <= 90; second += 1) {
      const code = String.fromCharCode(first, second);
      const name = names.of(code);
      if (name && name !== code && code !== "ZZ" && !/^(X|Q[M-Z])/.test(code)) result.push({ code, name });
    }
  }
  return result.sort((a, b) => a.name.localeCompare(b.name));
}

export function isValidCountry(code: string): boolean {
  return allCountries().some((country) => country.code === code);
}

// A typed amount ("1,234.50" or "1234.5") becomes a plain decimal string, or null when it isn't one.
// Money stays a string end to end (numeric in Postgres), never a float.
export function parseAmount(input: string, currency: string): string | null {
  const cleaned = input.trim().replace(/[\s,]/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  const [, decimals = ""] = cleaned.split(".");
  if (decimals.length > currencyFractionDigits(currency)) return null;
  return cleaned;
}

// AC-09.5: the amount in its own currency, formatted for the user's locale (e.g. de-DE → "1.234,56 €").
export function formatMoney(amount: string | number, currency: string, locale: string): string {
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(Number(amount));
}

// The first locale in an Accept-Language header that Intl supports, else en-US.
export function localeFromHeader(header: string | null): string {
  const candidates = (header ?? "")
    .split(",")
    .map((part) => part.split(";")[0]?.trim())
    .filter((tag): tag is string => Boolean(tag) && tag !== "*");
  for (const tag of candidates) {
    try {
      if (Intl.NumberFormat.supportedLocalesOf([tag]).length > 0) return tag;
    } catch {
      // An invalid tag is skipped.
    }
  }
  return "en-US";
}

// "https://www.Chase.com/path" → "chase.com"; anything that isn't a host name → null.
export function normalizeDomain(input: string): string | null {
  const trimmed = input.trim().toLowerCase();
  if (!trimmed) return null;
  const host = trimmed
    .replace(/^[a-z]+:\/\//, "")
    .split(/[/?#]/)[0]
    ?.replace(/^www\./, "")
    .replace(/:\d+$/, "");
  if (!host || !/^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host)) return null;
  return host;
}

// D-062: Logo.dev CDN image by domain, else by brand name (e.g. an account's institution), with the
// publishable token. fallback=404 makes a missing logo fail, so the icon falls back to initials.
// null means "show initials".
export function logoUrl(
  brand: { domain: string | null; name: string | null },
  token: string | undefined,
  size = 64,
): string | null {
  if (!token) return null;
  const name = brand.name?.trim();
  const path = brand.domain
    ? encodeURIComponent(brand.domain)
    : name
      ? `name/${encodeURIComponent(name)}`
      : null;
  if (!path) return null;
  return `https://img.logo.dev/${path}?token=${encodeURIComponent(token)}&size=${size}&format=png&retina=true&fallback=404`;
}

// "1234.5000" → "1234.5", "10.0000" → "10": a stored numeric shown for editing without float rounding.
export function trimDecimal(value: string): string {
  return value.includes(".") ? value.replace(/0+$/, "").replace(/\.$/, "") : value;
}
