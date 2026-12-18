import { describe, expect, it } from "vitest";
import {
  allCountries,
  formatMoney,
  isValidCurrency,
  localeFromHeader,
  logoUrl,
  normalizeDomain,
  parseAmount,
  trimDecimal,
} from "@/lib/domain/entities";
import { parseAccountForm, parsePayorForm, parseProviderForm } from "@/lib/domain/entityForms";

const account = {
  name: "Everyday",
  institution: "Chase",
  type: "checking",
  currency: "USD",
  balance: "1,234.56",
  country: "US",
  domain: "https://www.chase.com/personal",
};

describe("F-09 – F-11 entity rules", () => {
  it("AC-09.2 the currency picker accepts any ISO 4217 code and nothing else", () => {
    for (const code of ["USD", "EUR", "JPY", "CLP", "XAU", "CLF", "KWD", "VES"])
      expect(isValidCurrency(code)).toBe(true);
    for (const code of ["usd", "US", "ABC", "DOLLAR", "XTS", "XXX", ""])
      expect(isValidCurrency(code)).toBe(false);
  });

  it("AC-09.2 saving an account without a currency shows Currency is required", () => {
    const result = parseAccountForm({ ...account, currency: "" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.currency).toEqual(["Currency is required"]);
  });

  it("AC-09.1 a complete account form becomes clean input", () => {
    expect(parseAccountForm(account)).toEqual({
      ok: true,
      data: { ...account, balance: "1234.56", domain: "chase.com" },
    });
  });

  it("AC-09.1 required account fields, amounts per currency precision, country and website are checked", () => {
    const result = parseAccountForm({
      name: " ",
      institution: "",
      type: "loan",
      currency: "JPY",
      balance: "10.5",
      country: "XX",
      domain: "not a site",
    });
    expect(result.ok).toBe(false);
    if (!result.ok)
      expect(result.errors).toEqual({
        name: ["Required"],
        institution: ["Required"],
        type: ["Type is required"],
        balance: ["Enter an amount like 1234.56"],
        country: ["Choose a country from the list"],
        domain: ["Enter a website like example.com"],
      });
  });

  it("AC-10.2 saving a payor without a currency or category shows both messages", () => {
    const result = parsePayorForm({ name: "Acme", category: "", currency: "" });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.category).toEqual(["Category is required"]);
      expect(result.errors.currency).toEqual(["Currency is required"]);
    }
  });

  it("AC-11.2 saving a provider without a currency or category shows both messages", () => {
    const result = parseProviderForm({ name: "Verizon", category: "phones", currency: "" });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.category).toEqual(["Category is required"]);
      expect(result.errors.currency).toEqual(["Currency is required"]);
    }
  });

  it("AC-11.3 editing a provider keeps the structured address when its line is unchanged", () => {
    const existing = {
      street: "140 West St",
      city: "New York",
      zip: "10007",
      state: "NY",
      country: "United States",
      lat: 1,
      lng: 2,
    };
    const same = parseProviderForm(
      {
        name: "Verizon",
        category: "telecom",
        currency: "usd",
        address: "140 West St, New York, NY 10007, United States",
      },
      existing,
    );
    expect(same.ok && same.data.address).toEqual(existing);
    expect(same.ok && same.data.currency).toBe("USD");
    const moved = parseProviderForm(
      { name: "Verizon", category: "telecom", currency: "USD", address: "1 Main St" },
      existing,
    );
    expect(moved.ok && moved.data.address?.street).toBe("1 Main St");
  });

  it("AC-09.5 balances are formatted in the account's currency for the user's locale", () => {
    expect(formatMoney("1234.56", "EUR", "de-DE")).toBe("1.234,56\u00a0€");
    expect(formatMoney("1234.56", "USD", "en-US")).toBe("$1,234.56");
    expect(formatMoney("1234", "JPY", "ja-JP")).toBe("￥1,234");
    expect(localeFromHeader("de-DE,de;q=0.9,en;q=0.8")).toBe("de-DE");
    expect(localeFromHeader(null)).toBe("en-US");
    expect(localeFromHeader("*")).toBe("en-US");
  });

  it("parses amounts without floats and trims stored decimals", () => {
    expect(parseAmount("1 234.5", "USD")).toBe("1234.5");
    expect(parseAmount("-20", "USD")).toBe("-20");
    expect(parseAmount("12.345", "USD")).toBeNull();
    expect(parseAmount("12.345", "KWD")).toBe("12.345");
    expect(parseAmount("abc", "USD")).toBeNull();
    expect(trimDecimal("1234.5000")).toBe("1234.5");
    expect(trimDecimal("10.0000")).toBe("10");
    expect(trimDecimal("7")).toBe("7");
  });

  it("normalizes websites to a host name", () => {
    expect(normalizeDomain("HTTPS://www.Chase.com/path?x=1")).toBe("chase.com");
    expect(normalizeDomain("bbva.es")).toBe("bbva.es");
    expect(normalizeDomain("localhost")).toBeNull();
    expect(normalizeDomain("")).toBeNull();
  });

  it("AC-09.1 brand icons come from Logo.dev by domain, else by brand name, and need a token", () => {
    expect(logoUrl({ domain: "chase.com", name: "Chase" }, "pk_x")).toBe(
      "https://img.logo.dev/chase.com?token=pk_x&size=64&format=png&retina=true&fallback=404",
    );
    expect(logoUrl({ domain: null, name: "Banco Santander" }, "pk_x")).toContain(
      "img.logo.dev/name/Banco%20Santander?",
    );
    expect(logoUrl({ domain: "chase.com", name: "Chase" }, undefined)).toBeNull();
    expect(logoUrl({ domain: null, name: " " }, "pk_x")).toBeNull();
  });

  it("lists real countries only", () => {
    const codes = allCountries().map((country) => country.code);
    expect(codes).toContain("US");
    expect(codes).toContain("ES");
    expect(codes).not.toContain("ZZ");
    expect(codes).not.toContain("XK".replace("K", "A"));
  });
});
