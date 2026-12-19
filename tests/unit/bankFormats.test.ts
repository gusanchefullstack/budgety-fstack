import { describe, expect, it } from "vitest";
import { sniffStatement } from "@/lib/domain/imports";
import {
  applyMapping,
  decodeText,
  mappingFailureDetail,
  parseAmount,
  parseCsv,
  parseDate,
  parseMarkedAmount,
  tableRows,
  type ColumnMapping,
} from "@/lib/domain/statements";

// Bank exports, written as their usual shapes with made-up rows (not confirmed specs, not anyone's
// real file). Each runs through the same steps as an import (parseCsv → tableRows → applyMapping) with
// the right mapping, and with a plausible wrong one: the model's labels are hints, and the Citi failure
// came from trusting one.

const base: ColumnMapping = {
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

type Fixture = {
  name: string;
  csv: string;
  mapping: ColumnMapping;
  wrong: Partial<ColumnMapping>;
  // Signed cents from the holder's side, in file order.
  expected: [string, number][];
};

const fixtures: Fixture[] = [
  {
    name: "Citi checking (Status, dashed dates, Debit/Credit)",
    csv: `Status,Date,Description,Debit,Credit
Cleared,12-16-2026,"POWER CO ONLINE : ACH Electronic Debit ",73.20,,
Cleared,12-15-2026,"RIDESHARE *TRIP : Mobile Purchase ",7.00,,
Cleared,12-01-2026,"ACME PAYROLL : ACH Credit ",,3000.00,
`,
    mapping: {
      ...base,
      dateColumn: 1,
      descriptionColumn: 2,
      amountColumn: null,
      withdrawalColumn: 3,
      depositColumn: 4,
    },
    wrong: { dateFormat: "other" },
    expected: [
      ["2026-12-16", -7320],
      ["2026-12-15", -700],
      ["2026-12-01", 300000],
    ],
  },
  {
    name: "Chase checking (signed Amount next to a Type column)",
    csv: `Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #
DEBIT,12/16/2026,"GROCERY MART 123",-54.10,DEBIT_CARD,1945.90,,
CREDIT,12/15/2026,"ACME PAYROLL PPD",2000.00,ACH_CREDIT,2000.00,,
`,
    mapping: { ...base, dateColumn: 1, descriptionColumn: 2, amountColumn: 3 },
    // A type column picked on amounts that are already signed must not flip anything.
    wrong: { typeColumn: 4 },
    expected: [
      ["2026-12-16", -5410],
      ["2026-12-15", 200000],
    ],
  },
  {
    name: "Chase card (purchases negative, Type Sale/Payment)",
    csv: `Transaction Date,Post Date,Description,Category,Type,Amount,Memo
12/14/2026,12/15/2026,COFFEE HOUSE,Food & Drink,Sale,-4.50,
12/10/2026,12/10/2026,AUTOMATIC PAYMENT - THANK,,Payment,250.00,
`,
    mapping: { ...base, descriptionColumn: 2, amountColumn: 5, typeColumn: 4 },
    wrong: { dateFormat: "DD/MM/YYYY" },
    expected: [
      ["2026-12-14", -450],
      ["2026-12-10", 25000],
    ],
  },
  {
    name: "Bank of America checking (summary above the table)",
    csv: `Description,,Summary Amt.
Beginning balance as of 12/01/2026,,"1,000.00"
Total credits,,"2,000.00"
Total debits,,"-54.10"
Ending balance as of 12/16/2026,,"2,945.90"

Date,Description,Amount,Running Bal.
12/01/2026,Beginning balance as of 12/01/2026,,"1,000.00"
12/15/2026,"ACME PAYROLL DES:PAYROLL","2,000.00","3,000.00"
12/16/2026,"GROCERY MART 123","-54.10","2,945.90"
`,
    mapping: { ...base },
    wrong: { hasHeader: false },
    expected: [
      ["2026-12-15", 200000],
      ["2026-12-16", -5410],
    ],
  },
  {
    name: "Wells Fargo (no header row)",
    csv: `"12/16/2026","-54.10","*","","GROCERY MART 123"
"12/15/2026","2000.00","*","","ACME PAYROLL"
`,
    mapping: { ...base, hasHeader: false, descriptionColumn: 4, amountColumn: 1 },
    wrong: { hasHeader: true },
    expected: [
      ["2026-12-16", -5410],
      ["2026-12-15", 200000],
    ],
  },
  {
    name: "American Express card (charges positive)",
    csv: `Date,Description,Amount
12/16/2026,STREAMING SERVICE,15.99
12/12/2026,ONLINE PAYMENT - THANK YOU,-500.00
`,
    mapping: { ...base, negativeAmountMeans: "money_in" },
    wrong: { dateFormat: "other" },
    expected: [
      ["2026-12-16", -1599],
      ["2026-12-12", 50000],
    ],
  },
  {
    name: "Capital One card (ISO dates, Debit/Credit)",
    csv: `Transaction Date,Posted Date,Card No.,Description,Category,Debit,Credit
2026-12-16,2026-12-17,1234,HARDWARE STORE,Merchandise,32.40,
2026-12-11,2026-12-11,1234,CAPITAL ONE AUTOPAY PYMT,Payment/Credit,,120.00
`,
    mapping: { ...base, descriptionColumn: 3, amountColumn: null, withdrawalColumn: 5, depositColumn: 6 },
    wrong: { dateFormat: "DD/MM/YYYY" },
    expected: [
      ["2026-12-16", -3240],
      ["2026-12-11", 12000],
    ],
  },
  {
    name: "Discover card (charges positive, payments negative)",
    csv: `Trans. Date,Post Date,Description,Amount,Category
12/16/2026,12/16/2026,GAS STATION 55,41.25,Gasoline
12/09/2026,12/09/2026,DIRECTPAY FULL BALANCE,-300.00,Payments and Credits
`,
    mapping: { ...base, descriptionColumn: 2, amountColumn: 3, negativeAmountMeans: "money_in" },
    wrong: { hasHeader: false },
    expected: [
      ["2026-12-16", -4125],
      ["2026-12-09", 30000],
    ],
  },
  {
    name: "German bank (title line, semicolons, DD.MM.YYYY, 1.234,56)",
    csv: `Kontoumsätze Girokonto
Buchungstag;Verwendungszweck;Betrag
16.12.2026;Supermarkt;-54,10
15.12.2026;Gehalt ACME GmbH;2.000,00
03.12.2026;Miete;-1.200,00
`,
    mapping: {
      ...base,
      dateFormat: "DD.MM.YYYY",
      decimalSeparator: ",",
      currency: "EUR",
    },
    // 03.12 reads either way; 16.12 and 15.12 only day-first, so the column overrules the label; and
    // "54,10" read with a point would be 5,410.00.
    wrong: { dateFormat: "MM/DD/YYYY", decimalSeparator: "." },
    expected: [
      ["2026-12-16", -5410],
      ["2026-12-15", 200000],
      ["2026-12-03", -120000],
    ],
  },
  {
    name: "UK bank (dates in words, unsigned amounts with a DR/CR type column)",
    csv: `Date,Type,Description,Amount
16 Dec 2026,DR,CORNER SHOP,12.30
15 Dec 2026,CR,ACME LTD SALARY,2500.00
`,
    mapping: {
      ...base,
      dateColumn: 0,
      descriptionColumn: 2,
      amountColumn: 3,
      typeColumn: 1,
      currency: "GBP",
    },
    wrong: { dateFormat: "other" },
    expected: [
      ["2026-12-16", -1230],
      ["2026-12-15", 250000],
    ],
  },
  {
    name: "Card export with unsigned charges and a Category column",
    csv: `Date,Description,Category,Amount
12/16/2026,BOOKSHOP,Shopping,18.00
12/14/2026,PIZZERIA,Dining,26.50
`,
    mapping: { ...base, descriptionColumn: 1, amountColumn: 3, negativeAmountMeans: "money_in" },
    // The model calls the category column a type column: it holds no debit/credit words, so it's ignored.
    wrong: { typeColumn: 2 },
    expected: [
      ["2026-12-16", -1800],
      ["2026-12-14", -2650],
    ],
  },
  {
    name: "Card statement with CR markers in the amount",
    csv: `Posted,Description,Amount
20261216,AIRLINE TICKET,450.00
20261210,PAYMENT RECEIVED,450.00 CR
`,
    mapping: { ...base, negativeAmountMeans: "money_in" },
    wrong: { dateFormat: "other" },
    expected: [
      ["2026-12-16", -45000],
      ["2026-12-10", 45000],
    ],
  },
];

describe("bank export fixtures", () => {
  for (const f of fixtures) {
    const rows = tableRows(parseCsv(f.csv));
    const read = (m: ColumnMapping) => {
      const result = applyMapping(rows, m);
      return { ...result, pairs: result.rows.map((r) => [r.date, r.cents]) };
    };

    it(`${f.name}: reads every row with the right mapping`, () => {
      const result = read(f.mapping);
      expect(result.pairs).toEqual(f.expected);
      expect(result.failure).toBeNull();
    });

    it(`${f.name}: still reads every row with a plausible wrong mapping`, () => {
      expect(read({ ...f.mapping, ...f.wrong }).pairs).toEqual(f.expected);
    });
  }
});

describe("reading values", () => {
  it("reads dates written in words and compact dates under any label", () => {
    for (const label of ["MM/DD/YYYY", "DD/MM/YYYY", "other"] as const) {
      expect(parseDate("16 Dec 2026", label)).toBe("2026-12-16");
      expect(parseDate("Dec 16, 2026", label)).toBe("2026-12-16");
      expect(parseDate("December 16th 2026", label)).toBe("2026-12-16");
      expect(parseDate("16-Dec-26", label)).toBe("2026-12-16");
      expect(parseDate("20261216", label)).toBe("2026-12-16");
      expect(parseDate("16 de diciembre de 2026", label)).toBe("2026-12-16");
      expect(parseDate("16. Dez. 2026", label)).toBe("2026-12-16");
    }
    expect(parseDate("16 Foo 2026", "other")).toBeNull();
    expect(parseDate("Main 12 2026", "other")).toBeNull();
    expect(parseDate("Marriott 12, 2026", "other")).toBeNull();
    expect(parseDate("16 Sept 2026", "other")).toBe("2026-09-16");
    expect(parseDate("20261332", "other")).toBeNull();
  });

  it("CR and DR set the sign whatever the column convention", () => {
    expect(parseMarkedAmount("12.00 CR", ".")).toEqual({ cents: 1200, marked: true });
    expect(parseMarkedAmount("12.00CR", ".")).toEqual({ cents: 1200, marked: true });
    expect(parseMarkedAmount("DR 12.00", ".")).toEqual({ cents: -1200, marked: true });
    expect(parseMarkedAmount("-12.00 cr", ".")).toEqual({ cents: 1200, marked: true });
    expect(parseMarkedAmount("12.00", ".")).toEqual({ cents: 1200, marked: false });
    expect(parseAmount("1.234,56 CR", ",")).toBe(123456);
    expect(parseMarkedAmount("CREDIT", ".").cents).toBeNull();
  });

  it("an unknown type never gets a guessed sign", () => {
    const rows = parseCsv(`Date,Type,Description,Amount
12/16/2026,DR,SHOP,10.00
12/15/2026,CR,REFUND,4.00
12/14/2026,DR,SHOP,3.00
12/13/2026,DR,SHOP,2.00
12/12/2026,ADJ,MYSTERY,5.00
`);
    const result = applyMapping(rows, { ...base, descriptionColumn: 2, amountColumn: 3, typeColumn: 1 });
    expect(result.rows.map((r) => r.cents)).toEqual([-1000, 400, -300, -200]);
    expect(result.unreadable).toBe(1);
  });

  it("picks the delimiter from the first lines, not only a title line", () => {
    expect(parseCsv("Statement\na;b;c\n1;2;3\n")[1]).toEqual(["a", "b", "c"]);
  });

  it("keeps a table that starts on the first line", () => {
    const rows = parseCsv("Date,Description,Amount\n12/16/2026,SHOP,-1.00\n12/15/2026,SHOP,-2.00\n");
    expect(tableRows(rows)).toEqual(rows);
  });
});

describe("what production does before parsing", () => {
  it("accepts the German and Bank of America shapes as bytes, UTF-8 or Latin-1", () => {
    const german =
      "Kontoumsätze Girokonto\nBuchungstag;Verwendungszweck;Betrag\n16.12.2026;Supermarkt;-54,10\n15.12.2026;Gehalt;2.000,00\n";
    const latin1 = Uint8Array.from([...german].map((c) => c.charCodeAt(0)));
    for (const bytes of [new TextEncoder().encode(german), latin1]) {
      expect(sniffStatement("csv", bytes)).toBe(true);
      const rows = tableRows(parseCsv(decodeText(bytes)));
      expect(rows[0]).toEqual(["Buchungstag", "Verwendungszweck", "Betrag"]);
    }
    const bofa = new TextEncoder().encode(fixtures[3]!.csv);
    expect(sniffStatement("csv", bofa)).toBe(true);
    expect(tableRows(parseCsv(decodeText(bofa)))[0]).toEqual([
      "Date",
      "Description",
      "Amount",
      "Running Bal.",
    ]);
  });
});

describe("why a file read nothing", () => {
  const header = ["Status", "Date", "Description", "Amount"];
  const rows = [header, ["Cleared", "someday", "SHOP", "1.00"], ["Cleared", "another day", "SHOP", "2.00"]];
  const mapping = { ...base, dateColumn: 1, descriptionColumn: 2, amountColumn: 3 };

  it("names the column whose dates couldn't be read", () => {
    const result = applyMapping(rows, mapping);
    expect(result.failure).toBe("dates");
    expect(mappingFailureDetail("dates", header, mapping)).toBe(
      'We couldn\'t read the dates in the "Date" column.',
    );
  });

  it("says when the amounts can't be read, and when the columns make no sense", () => {
    const noAmounts = rows.map((r, i) => (i === 0 ? r : [r[0]!, "12/16/2026", r[2]!, "n/a"]));
    expect(applyMapping(noAmounts, mapping).failure).toBe("amounts");
    expect(applyMapping(rows, { ...mapping, dateColumn: null }).failure).toBe("columns");
    expect(mappingFailureDetail("amounts", null, mapping)).toBe(
      "We couldn't read the amounts in the amount column.",
    );
  });
});
