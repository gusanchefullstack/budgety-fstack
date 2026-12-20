import { describe, expect, it } from "vitest";
import { looksLikeTransfer, pairUp, parseTransferChoice, transferSides } from "@/lib/domain/transfers";

const isId = (v: string) => /^[0-9a-f-]{36}$/.test(v);
const ID = "11111111-1111-4111-8111-111111111111";

describe("D-144 transfer detection", () => {
  it("AC-19.13 reads card payments and moves between own accounts as transfers, not payments to people", () => {
    for (const text of [
      "PAYMENT THANK YOU",
      "Payment, Thank You - Web",
      "AUTOPAY 241203 CITI CARD",
      "ONLINE PAYMENT TO CREDIT CARD",
      "Online Transfer to SAV ...4821",
      "TRANSFER TO CHK 9912",
      "Credit card payment",
      "XFER FROM SAVINGS",
    ])
      expect(looksLikeTransfer(text), text).toBe(true);
    for (const text of [
      "Zelle payment to Ana",
      "VENMO PAYMENT 1234",
      "WHOLE FOODS #123",
      "Payroll ACME",
      "Transfer fee",
      "AMAZON MKTPLACE PMTS",
    ])
      expect(looksLikeTransfer(text), text).toBe(false);
  });

  it("AC-19.12 pairs each row with the closest opposite amount within 4 days, each one once", () => {
    const rows = [
      { id: "r1", date: "2027-03-14", cents: 50_000 },
      { id: "r2", date: "2027-03-20", cents: 50_000 },
      { id: "r3", date: "2027-03-14", cents: 12_000 },
    ];
    const saved = [
      { id: "s1", date: "2027-03-12", cents: -50_000 },
      { id: "s2", date: "2027-03-19", cents: -50_000 },
      { id: "s3", date: "2027-03-14", cents: 12_000 },
      { id: "s4", date: "2027-03-30", cents: -12_000 },
    ];
    const pairs = pairUp(rows, saved, true);
    expect(pairs.get("r1")?.id).toBe("s1");
    expect(pairs.get("r2")?.id).toBe("s2");
    // Same direction isn't the other half; 16 days is outside the window.
    expect(pairs.has("r3")).toBe(false);
  });

  it("AC-19.12 one saved half is never given to two rows, and the window is 4 days", () => {
    const rows = [
      { id: "a", date: "2027-03-15", cents: -2_500 },
      { id: "b", date: "2027-03-16", cents: -2_500 },
    ];
    const pairs = pairUp(rows, [{ id: "s", date: "2027-03-16", cents: 2_500 }], true);
    expect([...pairs.keys()]).toEqual(["b"]);
    expect(
      pairUp(
        [{ id: "c", date: "2027-03-20", cents: -2_500 }],
        [{ id: "s", date: "2027-03-16", cents: 2_500 }],
        true,
      ).size,
    ).toBe(1);
    expect(
      pairUp(
        [{ id: "c", date: "2027-03-21", cents: -2_500 }],
        [{ id: "s", date: "2027-03-16", cents: 2_500 }],
        true,
      ).size,
    ).toBe(0);
  });

  it("AC-19.14 a transfer already recorded on the account covers a row moving the same way", () => {
    const recorded = pairUp(
      [{ id: "r", date: "2027-03-15", cents: 50_000 }],
      [{ id: "t", date: "2027-03-13", cents: 50_000 }],
      false,
    );
    expect(recorded.get("r")?.id).toBe("t");
  });

  it("money out of the import's account goes to the other one, money in comes from it", () => {
    expect(transferSides("card", "checking", -100)).toEqual({ accountId: "card", toAccountId: "checking" });
    expect(transferSides("card", "checking", 100)).toEqual({ accountId: "checking", toAccountId: "card" });
  });

  it("reads the form's choice and refuses anything that isn't an id", () => {
    expect(parseTransferChoice(`match:${ID}`, isId)).toEqual({ kind: "match", transactionId: ID });
    expect(parseTransferChoice(ID, isId)).toEqual({ kind: "account", accountId: ID });
    expect(parseTransferChoice("", isId)).toBeNull();
    expect(parseTransferChoice("match:nope", isId)).toBeNull();
  });
});
