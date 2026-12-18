// F-09 – F-11 form rules: what each field accepts and the exact error messages (AC-09.2, AC-10.2, AC-11.2).
// Pure: takes the submitted strings, returns clean input or field errors plus the values to show again.

import {
  accountTypes,
  CATEGORY_REQUIRED,
  CURRENCY_REQUIRED,
  isValidCountry,
  isValidCurrency,
  normalizeDomain,
  parseAmount,
  payorCategories,
  type AccountType,
  type PayorCategory,
} from "@/lib/domain/entities";
import { providerCategories, type ProviderCategory } from "@/lib/domain/providers";
import type { Address } from "@/db/schema/profile";

export const REQUIRED = "Required";
export const MAX_NAME_LENGTH = 120;

export type FieldErrors<Field extends string> = Partial<Record<Field, string[]>>;
export type FormResult<Field extends string, Data> =
  { ok: true; data: Data } | { ok: false; errors: FieldErrors<Field> };

type Raw = Record<string, string | undefined>;

function text(raw: Raw, key: string): string {
  return (raw[key] ?? "").trim();
}

function requiredText<Field extends string>(raw: Raw, key: Field, errors: FieldErrors<Field>): string {
  const value = text(raw, key);
  if (!value) errors[key] = [REQUIRED];
  else if (value.length > MAX_NAME_LENGTH) errors[key] = [`Use ${MAX_NAME_LENGTH} characters or fewer`];
  return value;
}

function currencyOf<Field extends string>(raw: Raw, key: Field, errors: FieldErrors<Field>): string {
  const value = text(raw, key).toUpperCase();
  if (!value) errors[key] = [CURRENCY_REQUIRED];
  else if (!isValidCurrency(value)) errors[key] = ["Choose a valid ISO 4217 currency"];
  return value;
}

function countryOf<Field extends string>(raw: Raw, key: Field, errors: FieldErrors<Field>): string | null {
  const value = text(raw, key).toUpperCase();
  if (!value) return null;
  if (!isValidCountry(value)) errors[key] = ["Choose a country from the list"];
  return value;
}

function domainOf<Field extends string>(raw: Raw, key: Field, errors: FieldErrors<Field>): string | null {
  const value = text(raw, key);
  if (!value) return null;
  const domain = normalizeDomain(value);
  if (!domain) errors[key] = ["Enter a website like example.com"];
  return domain;
}

function categoryOf<Field extends string, Category extends string>(
  raw: Raw,
  key: Field,
  allowed: readonly Category[],
  errors: FieldErrors<Field>,
): Category {
  const value = text(raw, key);
  if (!allowed.includes(value as Category)) errors[key] = [CATEGORY_REQUIRED];
  return value as Category;
}

export type AccountField = "name" | "institution" | "type" | "currency" | "balance" | "country" | "domain";
export type AccountData = {
  name: string;
  institution: string;
  type: AccountType;
  currency: string;
  balance: string;
  country: string | null;
  domain: string | null;
};

export function parseAccountForm(raw: Raw): FormResult<AccountField, AccountData> {
  const errors: FieldErrors<AccountField> = {};
  const name = requiredText(raw, "name", errors);
  const institution = requiredText(raw, "institution", errors);
  const typeValue = text(raw, "type");
  if (!accountTypes.includes(typeValue as AccountType)) errors.type = ["Type is required"];
  const currency = currencyOf(raw, "currency", errors);
  const balanceText = text(raw, "balance");
  let balance = "";
  if (!balanceText) errors.balance = [REQUIRED];
  else if (!errors.currency) {
    balance = parseAmount(balanceText, currency) ?? "";
    if (!balance) errors.balance = ["Enter an amount like 1234.56"];
  }
  const country = countryOf(raw, "country", errors);
  const domain = domainOf(raw, "domain", errors);
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    data: { name, institution, type: typeValue as AccountType, currency, balance, country, domain },
  };
}

export type PayorField = "name" | "category" | "currency" | "country" | "domain";
export type PayorData = {
  name: string;
  category: PayorCategory;
  currency: string;
  country: string | null;
  domain: string | null;
};

export function parsePayorForm(raw: Raw): FormResult<PayorField, PayorData> {
  const errors: FieldErrors<PayorField> = {};
  const name = requiredText(raw, "name", errors);
  const category = categoryOf(raw, "category", payorCategories, errors);
  const currency = currencyOf(raw, "currency", errors);
  const country = countryOf(raw, "country", errors);
  const domain = domainOf(raw, "domain", errors);
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, data: { name, category, currency, country, domain } };
}

export type ProviderField = "name" | "category" | "currency" | "country" | "domain" | "address";
export type ProviderData = {
  name: string;
  category: ProviderCategory;
  currency: string;
  country: string | null;
  address: Address | null;
  domain: string | null;
};

// The provider address is one free-text line in P3 (street, city…); the structured parts from S-07
// suggestions are kept when the line is unchanged.
export function parseProviderForm(
  raw: Raw,
  existing: Address | null = null,
): FormResult<ProviderField, ProviderData> {
  const errors: FieldErrors<ProviderField> = {};
  const name = requiredText(raw, "name", errors);
  const category = categoryOf(raw, "category", providerCategories, errors);
  const currency = currencyOf(raw, "currency", errors);
  const country = countryOf(raw, "country", errors);
  const domain = domainOf(raw, "domain", errors);
  const line = text(raw, "address");
  if (line.length > 300) errors.address = ["Use 300 characters or fewer"];
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  const address = addressFromLine(line, existing);
  return { ok: true, data: { name, category, currency, country, address, domain } };
}

export function addressLine(address: Address | null): string {
  if (!address) return "";
  return [
    address.street,
    address.city,
    [address.state, address.zip].filter(Boolean).join(" "),
    address.country,
  ]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(", ");
}

function addressFromLine(line: string, existing: Address | null): Address | null {
  if (!line) return null;
  if (existing && addressLine(existing) === line) return existing;
  return { street: line, city: "", zip: "", state: "", country: "", lat: null, lng: null };
}
