import type { ColumnMapping } from "@/lib/domain/statements";

// Bank exports, written as their usual shapes with made-up rows (not confirmed specs, not anyone's
// real file). Shared by the unit tests and a one-off live check of the column-mapping agent.

export const base: ColumnMapping = {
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

export type Fixture = {
  name: string;
  csv: string;
  mapping: ColumnMapping;
  wrong: Partial<ColumnMapping>;
  // Signed cents from the holder's side, in file order.
  expected: [string, number][];
};

export const fixtures: Fixture[] = [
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
    // The model can't tell plain amounts are charges; the CR markers on the others show it.
    wrong: { dateFormat: "other", negativeAmountMeans: "money_out" },
    expected: [
      ["2026-12-16", -45000],
      ["2026-12-10", 45000],
    ],
  },
];
