// AC-22.2 (D-110): what a report's PDF contains, built from the same report data the screen shows. Pure, so
// the content is unit-tested; lib/pdf/ReportDocument.tsx only lays it out.
import { formatDate, type IsoDate } from "./dates";
import { REPORTS, type Report, type ReportId, type ReportRange } from "./reports";

export type PdfSeries = { label: string; color: string };
export type PdfChart = {
  title: string;
  series: PdfSeries[];
  rows: { label: string; values: number[] }[];
  percent?: boolean;
};
export type PdfTable = {
  title?: string;
  columns: { label: string; numeric?: boolean }[];
  rows: string[][];
  boldRows?: number[];
};
export type PdfModel = {
  title: string;
  subtitle: string;
  generated: string;
  totals: { label: string; value: string }[];
  chart: PdfChart | null;
  tables: PdfTable[];
  empty: boolean;
};

// The PDF's built-in fonts use WinAnsi (Latin-1 plus €, curly quotes and a few more): keep text inside it.
// Typographic spaces and dashes get plain equivalents; anything else they can't draw becomes "?".
const WIN_ANSI = /^[\x20-\x7e\xa0-\xff€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]*$/;

function latin(text: string): string {
  return text
    .replace(/[\u202f\u00a0\u2009]/g, " ")
    .replace(/\u2212/g, "-")
    .replace(/\u2013|\u2014/g, "-")
    .replace(/\u2192/g, "->")
    .replace(/\u2026/g, "...")
    .replace(/[^\x20-\x7e\xa0-\xff€‚ƒ„‘’“”•˜™šœžŸŠŒŽ]/g, "?");
}

// A currency whose symbol the fonts can't draw (₹, ₩, ₪…) is written with its ISO code instead.
function currencyFormat(locale: string, currency: string, options: Intl.NumberFormatOptions = {}) {
  const symbol = new Intl.NumberFormat(locale, { style: "currency", currency, ...options });
  const printable = WIN_ANSI.test(latinSpaces(symbol.format(1234.5)));
  return printable
    ? symbol
    : new Intl.NumberFormat(locale, { style: "currency", currency, currencyDisplay: "code", ...options });
}

function latinSpaces(text: string): string {
  return text.replace(/[\u202f\u00a0\u2009]/g, " ").replace(/\u2212/g, "-");
}

// Same hues as the screen (D-108) in hex, since the PDF has no theme.
export const PDF_COLORS = { income: "#00957a", expense: "#f47230", real: "#257de0", plan: "#b5b5b5" };

export function pdfFileName(id: ReportId, range: ReportRange): string {
  const slug = REPORTS[id].title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `budgety-${REPORTS[id].code.toLowerCase()}-${slug}-${range.from}-to-${range.to}.pdf`;
}

function buildPdfModel(args: {
  id: ReportId;
  report: Report;
  budgetName: string;
  currency: string;
  range: ReportRange;
  locale: string;
  generatedAt: Date;
  timeZone?: string;
}): PdfModel {
  const { id, report, currency, locale } = args;
  const moneyFormat = currencyFormat(locale, currency);
  const signedFormat = currencyFormat(locale, currency, { signDisplay: "exceptZero" });
  const money = (v: string | number) => latin(moneyFormat.format(Number(v)));
  const signed = (v: string | number) => latin(signedFormat.format(Number(v)));
  const pct = (v: number | null, sign = false) =>
    v === null
      ? "-"
      : latin(
          new Intl.NumberFormat(locale, {
            style: "percent",
            maximumFractionDigits: 0,
            ...(sign ? { signDisplay: "exceptZero" } : {}),
          }).format(v),
        );
  const date = (d: IsoDate | null) => (d ? latin(formatDate(d, locale)) : "-");
  const month = (m: string) =>
    latin(
      new Intl.DateTimeFormat(locale, { month: "short", year: "numeric", timeZone: "UTC" }).format(
        new Date(`${m}-01T00:00:00Z`),
      ),
    );
  const days = (n: number | null) =>
    n === null
      ? "-"
      : n === 0
        ? "On time"
        : `${Math.abs(n)} ${Math.abs(n) === 1 ? "day" : "days"} ${n < 0 ? "early" : "late"}`;

  const base: PdfModel = {
    title: `${REPORTS[id].code} ${REPORTS[id].title}`,
    subtitle: latin(
      `${args.budgetName} · ${formatDate(args.range.from, locale)} - ${formatDate(args.range.to, locale)} · ${currency}`,
    ),
    generated: latin(
      `Generated ${new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: args.timeZone }).format(args.generatedAt)}`,
    ),
    totals: [],
    chart: null,
    tables: [],
    empty: report.empty,
  };
  if (report.empty) return base;

  switch (report.kind) {
    case "r1": {
      const { income, expense } = report.totals;
      return {
        ...base,
        totals: [
          { label: "Income received", value: money(income.real) },
          { label: "Income expected", value: money(income.expected) },
          { label: "Expenses paid", value: money(expense.real) },
          { label: "Expenses expected", value: money(expense.expected) },
        ],
        chart: {
          title: "Expenses by category",
          series: [
            { label: "Expected", color: PDF_COLORS.plan },
            { label: "Real", color: PDF_COLORS.real },
          ],
          rows: report.categories
            .filter((c) => c.kind === "expense")
            .map((c) => ({ label: c.name, values: [Number(c.expected), Number(c.real)] })),
        },
        tables: [
          {
            columns: [
              { label: "Category / item" },
              { label: "Expected", numeric: true },
              { label: "Real", numeric: true },
              { label: "Difference", numeric: true },
            ],
            ...(() => {
              const rows: string[][] = [];
              const bold: number[] = [];
              for (const c of report.categories) {
                bold.push(rows.length);
                rows.push([c.name, money(c.expected), money(c.real), signed(c.difference)]);
                for (const i of c.items)
                  rows.push([`   ${i.name}`, money(i.expected), money(i.real), signed(i.difference)]);
              }
              return { rows, boldRows: bold };
            })(),
          },
        ],
      };
    }
    case "r2":
      return {
        ...base,
        totals: [
          { label: "Items", value: String(report.items.length) },
          { label: "Buckets", value: String(report.items.reduce((n, i) => n + i.buckets.length, 0)) },
        ],
        tables: report.items.map((item) => ({
          title: `${item.name} (${item.category})`,
          columns: [
            { label: "Period" },
            { label: "Expected", numeric: true },
            { label: "Expected date" },
            { label: "Real", numeric: true },
            { label: "Real date" },
            { label: "Accuracy", numeric: true },
            { label: "Timing", numeric: true },
          ],
          rows: item.buckets.map((b) => [
            `${date(b.periodStart)} - ${date(b.periodEnd)}`,
            money(b.expected),
            date(b.expectedDate),
            money(b.real),
            date(b.realDate),
            b.notDue ? "Not due" : pct(b.accuracy, true),
            days(b.timingDays),
          ]),
        })),
      };
    case "r3":
      return {
        ...base,
        totals: [
          { label: "Income", value: money(report.totals.income) },
          { label: "Expenses", value: money(report.totals.expense) },
          { label: "Net", value: signed(report.totals.net) },
        ],
        chart: {
          title: "Income and expenses by month",
          series: [
            { label: "Income", color: PDF_COLORS.income },
            { label: "Expenses", color: PDF_COLORS.expense },
          ],
          rows: report.months.map((m) => ({
            label: month(m.month),
            values: [Number(m.income), Number(m.expense)],
          })),
        },
        tables: [
          {
            columns: [
              { label: "Month" },
              { label: "Income", numeric: true },
              { label: "Expenses", numeric: true },
              { label: "Net", numeric: true },
            ],
            rows: [
              ...report.months.map((m) => [month(m.month), money(m.income), money(m.expense), signed(m.net)]),
              ["Total", money(report.totals.income), money(report.totals.expense), signed(report.totals.net)],
            ],
            boldRows: [report.months.length],
          },
        ],
      };
    case "r4": {
      const g = report.goal;
      return {
        ...base,
        totals: [
          { label: "Saved", value: signed(g.saved) },
          { label: "Target", value: money(g.target) },
          { label: "Goal reached", value: pct(g.attainment) },
          { label: "Savings rate", value: pct(report.rate) },
          ...(g.minIncome
            ? [
                {
                  label: "Minimum income",
                  value: `${money(g.minIncome.limit)} (${g.minIncome.met ? "met" : "missed"})`,
                },
              ]
            : []),
          ...(g.maxExpense
            ? [
                {
                  label: "Maximum expenses",
                  value: `${money(g.maxExpense.limit)} (${g.maxExpense.met ? "met" : "missed"})`,
                },
              ]
            : []),
        ],
        chart: {
          title: "Saved so far, by month",
          series: [{ label: "Saved so far", color: PDF_COLORS.income }],
          rows: report.months.map((m) => ({ label: month(m.month), values: [Math.max(0, Number(m.saved))] })),
        },
        tables: [
          {
            columns: [
              { label: "Month" },
              { label: "Income", numeric: true },
              { label: "Expenses", numeric: true },
              { label: "Saved", numeric: true },
              { label: "Rate", numeric: true },
              { label: "Saved so far", numeric: true },
            ],
            rows: report.months.map((m) => [
              month(m.month),
              money(m.income),
              money(m.expense),
              signed(m.net),
              pct(m.rate),
              signed(m.saved),
            ]),
          },
        ],
      };
    }
    case "r5":
      return {
        ...base,
        totals: report.groups.map((g) => ({
          label: g.label,
          value: `${pct(g.share)} (rule ${pct(g.target)})`,
        })),
        chart: {
          title: "Share against the 50/30/20 rule",
          percent: true,
          series: [
            { label: "Your share", color: PDF_COLORS.real },
            { label: "50/30/20 rule", color: PDF_COLORS.plan },
          ],
          rows: report.groups.map((g) => ({ label: g.label, values: [g.share, g.target] })),
        },
        tables: [
          {
            columns: [
              { label: "Group" },
              { label: "Amount", numeric: true },
              { label: "Share", numeric: true },
              { label: "Rule", numeric: true },
            ],
            rows: report.groups.map((g) => [g.label, money(g.amount), pct(g.share), pct(g.target)]),
          },
          ...(report.unmapped.length
            ? [
                {
                  title: "Not counted (no needs/wants/savings group)",
                  columns: [{ label: "Category" }, { label: "Amount", numeric: true }],
                  rows: report.unmapped.map((c) => [c.name, money(c.amount)]),
                },
              ]
            : []),
        ],
      };
    case "r6": {
      const t = report.totals;
      return {
        ...base,
        totals: [
          { label: "Money in", value: money(t.moneyIn) },
          { label: "Money out", value: money(t.moneyOut) },
          { label: "Transfers", value: money(t.transfersOut) },
          { label: "Net", value: signed(t.net) },
        ],
        chart: {
          title: "Money in and out by account",
          series: [
            { label: "Money in", color: PDF_COLORS.income },
            { label: "Money out", color: PDF_COLORS.expense },
          ],
          rows: report.accounts.map((a) => ({
            label: a.name,
            values: [Number(a.moneyIn) + Number(a.transfersIn), Number(a.moneyOut) + Number(a.transfersOut)],
          })),
        },
        tables: [
          {
            columns: [
              { label: "Account" },
              { label: "Income", numeric: true },
              { label: "Expenses", numeric: true },
              { label: "Transfers in", numeric: true },
              { label: "Transfers out", numeric: true },
              { label: "Net", numeric: true },
            ],
            rows: [
              ...report.accounts.map((a) => [
                a.name,
                money(a.moneyIn),
                money(a.moneyOut),
                money(a.transfersIn),
                money(a.transfersOut),
                signed(a.net),
              ]),
              [
                "Total",
                money(t.moneyIn),
                money(t.moneyOut),
                money(t.transfersIn),
                money(t.transfersOut),
                signed(t.net),
              ],
            ],
            boldRows: [report.accounts.length],
          },
        ],
      };
    }
    case "r7": {
      const { income, expense, saved } = report.totals;
      const share = (a: string) => (Number(income) > 0 ? pct(Number(a) / Number(income)) : "-");
      const outs = report.nodes.filter((n) => n.role === "expense" || n.role === "saved");
      const ins = report.nodes.filter((n) => n.role === "income" || n.role === "shortfall");
      return {
        ...base,
        totals: [
          { label: "Came in", value: money(income) },
          { label: "Went out", value: money(expense) },
          { label: Number(saved) >= 0 ? "Saved" : "Overspent", value: money(Math.abs(Number(saved))) },
        ],
        chart: {
          title: "Where the money went",
          series: [{ label: "Amount", color: PDF_COLORS.expense }],
          rows: outs.map((n) => ({ label: n.name, values: [Number(n.amount)] })),
        },
        tables: [
          {
            columns: [
              { label: "Flow" },
              { label: "Amount", numeric: true },
              { label: "Share of income", numeric: true },
            ],
            rows: [
              ...ins.map((n) => [`${n.name} -> Budget`, money(n.amount), share(n.amount)]),
              ...outs.map((n) => [`Budget -> ${n.name}`, money(n.amount), share(n.amount)]),
            ],
          },
        ],
      };
    }
  }
}

// Every string in the PDF, names typed by the user included, goes through the font filter.
function printable<T>(value: T): T {
  if (typeof value === "string") return latin(value) as T;
  if (Array.isArray(value)) return value.map(printable) as T;
  if (value && typeof value === "object")
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, printable(v)])) as T;
  return value;
}

export function reportPdfModel(args: Parameters<typeof buildPdfModel>[0]): PdfModel {
  return printable(buildPdfModel(args));
}
