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

// Each fixture runs through the same steps as an import (parseCsv → tableRows → applyMapping) with the
// right mapping, and with a plausible wrong one: the model's labels are hints, and the Citi failure came
// from trusting one.
import { base, fixtures } from "./fixtures/bankExports";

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
