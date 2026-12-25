import { describe, expect, it } from "vitest";
import {
  applyMapping,
  resolveDateFormat,
  cleanStatement,
  cutoffDate,
  dedupeKey,
  existingKeys,
  matchAccount,
  mergeChunks,
  pageChunks,
  parseAmount,
  parseCsv,
  parseDate,
  sampleText,
  sheetCellText,
  stage,
  suggestedAccountName,
  withOccurrences,
  type ColumnMapping,
  type Extracted,
} from "@/lib/domain/statements";
import {
  sniffStatement,
  STATEMENT_ERROR,
  isOwnStatementPath,
  statementPrefix,
  validateStatement,
} from "@/lib/domain/imports";

describe("statement values", () => {
  it("parses signed amounts in both decimal styles", () => {
    expect(parseAmount("-12.50", ".")).toBe(-1250);
    expect(parseAmount("(12.50)", ".")).toBe(-1250);
    expect(parseAmount("12.50-", ".")).toBe(-1250);
    expect(parseAmount("$1,234.56", ".")).toBe(123456);
    expect(parseAmount("1.234,56 €", ",")).toBe(123456);
    expect(parseAmount("−7,00", ",")).toBe(-700);
    expect(parseAmount("", ".")).toBeNull();
    expect(parseAmount("abc", ".")).toBeNull();
  });

  it("parses dates in the mapped format, and ISO always", () => {
    expect(parseDate("03/04/2026", "MM/DD/YYYY")).toBe("2026-03-04");
    expect(parseDate("03/04/2026", "DD/MM/YYYY")).toBe("2026-04-03");
    expect(parseDate("03.04.26", "DD.MM.YYYY")).toBe("2026-04-03");
    expect(parseDate("2026-12-01", "MM/DD/YYYY")).toBe("2026-12-01");
    expect(parseDate("31/02/2026", "DD/MM/YYYY")).toBeNull();
    expect(parseDate("nope", "YYYY-MM-DD")).toBeNull();
  });

  it("reads CSV with quotes, semicolons and a BOM", () => {
    expect(parseCsv('\uFEFFDate,Desc,Amount\n2026-01-02,"Coffee, ""big""",-3.50\n\n')).toEqual([
      ["Date", "Desc", "Amount"],
      ["2026-01-02", 'Coffee, "big"', "-3.50"],
    ]);
    expect(parseCsv("Fecha;Concepto;Importe\r\n02/01/2026;Bar;-3,50")[1]).toEqual([
      "02/01/2026",
      "Bar",
      "-3,50",
    ]);
  });

  it("turns spreadsheet cells into text and shows the model only the first rows", () => {
    expect(sheetCellText(new Date(Date.UTC(2026, 0, 2)))).toBe("2026-01-02");
    expect(sheetCellText(null)).toBe("");
    const rows = Array.from({ length: 30 }, (_, i) => [`r${i}`, "x"]);
    expect(sampleText(rows).split("\n")).toHaveLength(9);
  });
});

const mapping: ColumnMapping = {
  hasHeader: true,
  dateColumn: 0,
  dateFormat: "MM/DD/YYYY",
  descriptionColumn: 1,
  amountColumn: 2,
  withdrawalColumn: null,
  depositColumn: null,
  decimalSeparator: ".",
  negativeAmountMeans: "money_out",
  currency: "USD",
  typeColumn: null,
};

describe("applyMapping", () => {
  it("reads a signed amount column and skips header and footer lines", () => {
    const { rows, unreadable } = applyMapping(
      [
        ["Date", "Description", "Amount"],
        ["01/05/2026", "PAYROLL", "2000.00"],
        ["01/06/2026", "COFFEE", "-4.25"],
        ["", "Total", ""],
      ],
      mapping,
    );
    expect(rows.map((r) => r.cents)).toEqual([200000, -425]);
    expect(unreadable).toBe(0);
  });

  it("reads withdrawal and deposit columns", () => {
    const { rows } = applyMapping(
      [
        ["Date", "Desc", "Out", "In"],
        ["01/05/2026", "RENT", "1200.00", ""],
        ["01/06/2026", "REFUND", "", "20.00"],
      ],
      { ...mapping, amountColumn: null, withdrawalColumn: 2, depositColumn: 3 },
    );
    expect(rows.map((r) => r.cents)).toEqual([-120000, 2000]);
  });

  it("reads a Citi export (Status, dashed dates, Debit/Credit) even when the model calls the dates 'other'", () => {
    const citi = [
      ["Status", "Date", "Description", "Debit", "Credit"],
      ["Cleared", "12-16-2026", "PGANDE WEB ONLINE", "73.20", "", ""],
      ["Cleared", "12-15-2026", "UBER *TRIP", "7.00", "", ""],
      ["Cleared", "12-01-2026", "ACME PAYROLL", "", "3000.00", ""],
    ];
    const result = applyMapping(citi, {
      ...mapping,
      dateColumn: 1,
      dateFormat: "other",
      descriptionColumn: 2,
      amountColumn: null,
      withdrawalColumn: 3,
      depositColumn: 4,
    });
    expect(result.dateFormat).toBe("MM/DD/YYYY");
    expect(result.unreadable).toBe(0);
    expect(result.rows.map((r) => [r.date, r.cents])).toEqual([
      ["2026-12-16", -7320],
      ["2026-12-15", -700],
      ["2026-12-01", 300000],
    ]);
  });

  it("lets the date column overrule a wrong day/month order, and keeps the hint when both read", () => {
    expect(resolveDateFormat(["16/12/2026", "03/12/2026"], "MM/DD/YYYY")).toBe("DD/MM/YYYY");
    expect(resolveDateFormat(["12/16/2026", "12/03/2026"], "DD/MM/YYYY")).toBe("MM/DD/YYYY");
    expect(resolveDateFormat(["03/04/2026", "05/06/2026"], "DD/MM/YYYY")).toBe("DD/MM/YYYY");
    expect(resolveDateFormat(["03/04/2026"], "other")).toBe("MM/DD/YYYY");
    expect(resolveDateFormat(["someday"], "other")).toBe("other");
  });

  it("flips the sign when negative means money in (card exports)", () => {
    const { rows } = applyMapping(
      [
        ["d", "x", "a"],
        ["01/05/2026", "SHOP", "30.00"],
      ],
      {
        ...mapping,
        negativeAmountMeans: "money_in",
      },
    );
    expect(rows[0]!.cents).toBe(-3000);
  });

  it("AC-19.7 counts rows with only a date or only an amount as unreadable", () => {
    const { rows, unreadable } = applyMapping(
      [
        ["d", "x", "a"],
        ["01/05/2026", "OK", "1.00"],
        ["garbage", "BAD", "2.00"],
        ["01/07/2026", "BAD", "n/a"],
      ],
      mapping,
    );
    expect(rows).toHaveLength(1);
    expect(unreadable).toBe(2);
  });

  it("reads nothing from a mapping without a date or amount column", () => {
    expect(applyMapping([["a"], ["b"]], { ...mapping, dateColumn: null }).rows).toEqual([]);
  });
});

describe("PDF results", () => {
  const raw = {
    account: { institution: " Northwind ", last4: "4821", currency: "usd", kind: "credit_card" },
    openingBalance: "-120.50",
    closingBalance: null,
    transactions: [
      {
        date: "2026-11-02",
        amount: "-12.00",
        description: "  CAFE   ONE ",
        counterparty: "Cafe One",
        category: "entertainment",
      },
      { date: null, amount: "5.00", description: "?", counterparty: null },
      { date: "2026-11-03", amount: "0", description: "zero", counterparty: null },
    ],
  };

  it("AC-19.7 keeps what was read and marks the rest partial", () => {
    const cleaned = cleanStatement(raw);
    expect(cleaned.rows).toEqual([
      {
        date: "2026-11-02",
        cents: -1200,
        description: "CAFE ONE",
        counterparty: "Cafe One",
        category: "entertainment",
      },
    ]);
    expect(cleaned.unreadable).toBe(2);
    expect(cleaned.partial).toBe(true);
    expect(cleaned.account).toEqual({
      institution: "Northwind",
      last4: "4821",
      currency: "USD",
      kind: "credit_card",
    });
    expect(cleaned.openingCents).toBe(-12050);
  });

  it("merges page chunks; a failed chunk makes the result partial", () => {
    const a = cleanStatement({ ...raw, transactions: [raw.transactions[0]!] });
    const merged = mergeChunks([a, null, { ...a, account: null }]);
    expect(merged.rows).toHaveLength(2);
    expect(merged.partial).toBe(true);
    expect(merged.account?.institution).toBe("Northwind");
    expect(pageChunks(12)).toEqual([
      [0, 1, 2, 3, 4],
      [5, 6, 7, 8, 9],
      [10, 11],
    ]);
  });
});

describe("staging", () => {
  const rows: Extracted["rows"] = [
    { date: "2025-11-01", cents: -500, description: "OLD", counterparty: "Old Shop", category: null },
    {
      date: "2026-12-01",
      cents: 200000,
      description: "ACME PAYROLL",
      counterparty: "Acme",
      category: "employer",
    },
    {
      date: "2026-12-02",
      cents: -450,
      description: "Starbucks #12",
      counterparty: "Starbucks",
      category: "entertainment",
    },
    {
      date: "2026-12-02",
      cents: -450,
      description: "Starbucks #12",
      counterparty: "Starbucks",
      category: "groceries",
    },
    {
      date: "2026-12-03",
      cents: -450,
      description: "Starbucks #9",
      counterparty: "STARBUCKS",
      category: "entertainment",
    },
    { date: "2026-12-04", cents: -1000, description: "ATM", counterparty: null, category: null },
  ];

  it("AC-19.4 leaves out rows more than 12 months before the upload", () => {
    expect(cutoffDate("2026-12-17")).toBe("2025-12-17");
    const staged = stage(
      { rows },
      { uploadDate: "2026-12-17", payors: [], providers: [], existingKeys: new Set() },
    );
    expect(staged.tooOld).toBe(1);
    expect(staged.rows).toHaveLength(5);
  });

  it("AC-19.1 groups counterparties into payors (in) and providers (out), matched by name", () => {
    const staged = stage(
      { rows },
      {
        uploadDate: "2026-12-17",
        payors: [],
        providers: [{ id: "p1", name: "Starbucks" }],
        existingKeys: new Set(),
      },
    );
    const byName = Object.fromEntries(staged.entities.map((e) => [e.name, e]));
    expect(byName.Acme).toMatchObject({ kind: "payor", category: "employer", matchId: null, count: 1 });
    expect(byName.Starbucks).toMatchObject({
      kind: "provider",
      matchId: "p1",
      count: 3,
      category: "entertainment",
    });
    expect(staged.rows.find((r) => r.description === "ATM")!.entityKey).toBeNull();
  });

  it("AC-19.3 flags rows already in the account, counting identical rows one by one", () => {
    const have = existingKeys([{ date: "2026-12-02", cents: -450, description: "STARBUCKS #12" }]);
    const staged = stage(
      { rows },
      { uploadDate: "2026-12-17", payors: [], providers: [], existingKeys: have },
    );
    const coffees = staged.rows.filter((r) => r.description === "Starbucks #12");
    expect(coffees.map((r) => r.duplicate)).toEqual([true, false]);
    expect(withOccurrences(["a", "a", "b"])).toEqual(["a#0", "a#1", "b#0"]);
    expect(dedupeKey("2026-12-02", -450, "Starbucks #12!")).toBe("2026-12-02|-450|starbucks 12");
  });
});

describe("account matching", () => {
  const accounts = [
    { id: "a", name: "Chase ····4821", institution: "Chase", currency: "USD", type: "checking" },
    { id: "b", name: "Chase Savings", institution: "Chase", currency: "EUR", type: "savings" },
    { id: "c", name: "Visa", institution: "Northwind Bank", currency: "USD", type: "credit_card" },
  ];

  it("AC-19.1 matches by the last 4 digits, or the only account at the bank in that currency", () => {
    expect(matchAccount({ institution: null, last4: "4821", currency: "USD" }, accounts)?.id).toBe("a");
    expect(matchAccount({ institution: "northwind bank", last4: null, currency: "USD" }, accounts)?.id).toBe(
      "c",
    );
    expect(matchAccount({ institution: "Chase", last4: "9999", currency: "USD" }, accounts)).toBeNull();
    expect(matchAccount({ institution: "Chase", last4: null, currency: "GBP" }, accounts)).toBeNull();
    // A card's statement doesn't go into the bank account at the same bank, or the other way round.
    const checking = { id: "z", name: "Main", institution: "Zed Bank", currency: "USD", type: "checking" };
    const zed = { institution: "Zed Bank", last4: "2222", currency: "USD" };
    expect(matchAccount({ ...zed, kind: "credit_card" }, [checking])).toBeNull();
    expect(matchAccount({ ...zed, kind: "checking" }, [checking])?.id).toBe("z");
    expect(matchAccount({ ...zed, kind: "other" }, [checking])?.id).toBe("z");
  });

  it("suggests a name for a new account", () => {
    expect(suggestedAccountName({ institution: "Chase", last4: "1234" }, "x.pdf")).toBe("Chase ····1234");
    expect(suggestedAccountName({ institution: null, last4: null }, "my_bank-export.csv")).toBe(
      "my bank export",
    );
  });
});

describe("upload checks", () => {
  it("AC-19.6 rejects other types and files over 10 MB with the spec message", () => {
    expect(validateStatement("s.pdf", 1000)).toBeNull();
    expect(validateStatement("s.CSV", 1000)).toBeNull();
    expect(validateStatement("s.xlsx", 10 * 1024 * 1024 + 1)).toBe(STATEMENT_ERROR);
    expect(validateStatement("s.docx", 10)).toBe(STATEMENT_ERROR);
    expect(STATEMENT_ERROR).toBe("Upload a pdf, csv or xlsx up to 10 MB");
  });

  it("checks file content and the user's own folder", () => {
    expect(sniffStatement("pdf", new TextEncoder().encode("%PDF-1.7"))).toBe(true);
    expect(sniffStatement("pdf", new TextEncoder().encode("hello"))).toBe(false);
    expect(sniffStatement("xlsx", new Uint8Array([0x50, 0x4b, 3, 4]))).toBe(true);
    expect(sniffStatement("csv", new Uint8Array([65, 0, 66]))).toBe(false);
    const prefix = statementPrefix("test", "u1");
    expect(isOwnStatementPath(`${prefix}0b0e7c1a-1111-4222-8333-444455556666.pdf`, prefix)).toBe(true);
    expect(isOwnStatementPath(`${prefix}../other/x.pdf`, prefix)).toBe(false);
    expect(isOwnStatementPath(`test/users/u2/statements/abcdefgh.pdf`, prefix)).toBe(false);
  });
});
