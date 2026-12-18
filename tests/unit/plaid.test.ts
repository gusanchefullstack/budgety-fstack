import { describe, expect, it, vi } from "vitest";
import { randomBytes } from "node:crypto";
import {
  accountKind,
  balanceCents,
  categoryHint,
  plaidRows,
  starKind,
  type PlaidTxInfo,
} from "@/lib/domain/plaid";

vi.mock("server-only", () => ({}));
const { open, seal } = await import("@/lib/crypto/secretBox");

const KEY = randomBytes(32).toString("base64");

describe("F-20 access tokens are sealed (D-068)", () => {
  it("AC-20.1 seals with AES-256-GCM and opens back; the text never holds the token", () => {
    const sealed = seal("access-sandbox-123", KEY);
    expect(sealed.startsWith("v1:")).toBe(true);
    expect(sealed).not.toContain("access-sandbox-123");
    expect(seal("access-sandbox-123", KEY)).not.toBe(sealed); // a fresh IV each time
    expect(open(sealed, KEY)).toBe("access-sandbox-123");
  });

  it("AC-20.1 a changed text or another key fails to open", () => {
    const sealed = seal("access-sandbox-123", KEY);
    const bytes = Buffer.from(sealed.slice(3), "base64");
    bytes[bytes.length - 1]! ^= 1;
    expect(() => open("v1:" + bytes.toString("base64"), KEY)).toThrow();
    expect(() => open(sealed, randomBytes(32).toString("base64"))).toThrow();
    expect(() => seal("x", "short")).toThrow(/32 bytes/);
  });
});

describe("F-20 Plaid data in the import review's shapes", () => {
  const tx = (over: Partial<PlaidTxInfo>): PlaidTxInfo => ({
    transactionId: "t1",
    accountId: "a1",
    date: "2026-11-02",
    amount: 12.5,
    name: "UBER TRIP",
    merchantName: "Uber",
    category: "TRANSPORTATION",
    pending: false,
    currency: "USD",
    ...over,
  });

  it("AC-20.2 flips Plaid's sign, keeps the id, skips pending rows and other accounts", () => {
    const rows = plaidRows(
      [
        tx({
          transactionId: "t2",
          date: "2026-11-05",
          amount: -2500,
          name: "ACME PAYROLL",
          merchantName: "Acme",
          category: "INCOME",
        }),
        tx({}),
        tx({ transactionId: "t3", pending: true }),
        tx({ transactionId: "t4", accountId: "other" }),
        tx({ transactionId: "t5", merchantName: null, name: "  RENT  ", category: null }),
      ],
      "a1",
    );
    expect(rows).toEqual([
      {
        date: "2026-11-02",
        cents: -1250,
        description: "UBER TRIP",
        counterparty: "Uber",
        category: "transport",
        plaidId: "t1",
      },
      {
        date: "2026-11-02",
        cents: -1250,
        description: "RENT",
        counterparty: "RENT",
        category: null,
        plaidId: "t5",
      },
      {
        date: "2026-11-05",
        cents: 250000,
        description: "ACME PAYROLL",
        counterparty: "Acme",
        category: "employer",
        plaidId: "t2",
      },
    ]);
  });

  it("AC-20.1 maps account types, the star's kinds and balances (owed is negative)", () => {
    expect(accountKind("depository", "checking")).toBe("checking");
    expect(accountKind("depository", "savings")).toBe("savings");
    expect(accountKind("credit", "credit card")).toBe("credit_card");
    expect(accountKind("investment", "ira")).toBe("brokerage");
    expect(accountKind("loan", "student")).toBe("other");
    expect(starKind("credit", "credit card")).toBe("credit");
    expect(starKind("investment", null)).toBe("other");
    expect(balanceCents({ type: "depository", current: 110.25 })).toBe(11025);
    expect(balanceCents({ type: "credit", current: 410 })).toBe(-41000);
    expect(balanceCents({ type: "credit", current: null })).toBeNull();
    expect(categoryHint("FOOD_AND_DRINK", -100)).toBe("groceries");
    expect(categoryHint("FOOD_AND_DRINK", 100)).toBeNull();
  });
});

describe("D-127 linked accounts", () => {
  it("AC-20.1 links bank and credit accounts only", async () => {
    const { isBudgetAccount } = await import("@/lib/domain/plaid");
    expect(
      ["depository", "credit", "loan", "investment", "other"].map((type) => isBudgetAccount({ type })),
    ).toEqual([true, true, false, false, false]);
  });
});
