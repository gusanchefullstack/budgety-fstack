import "server-only";
import { Client } from "eve/client";
import { z } from "zod";
import { isFakeMode, requireEnv } from "@/lib/integrations/mode";
import { payorCategories } from "@/lib/domain/entities";
import { providerCategories } from "@/lib/domain/providers";
import { DETAILS_SAMPLES, type BrandItem, type RawBrandDetails } from "@/lib/domain/brandDetails";
import type { ColumnMapping, RawStatement } from "@/lib/domain/statements";

export const AGENT_NAME = "document-extractor";

export type AgentUsage = { tokensIn: number; tokensOut: number };

// What the model returns for a receipt (AC-17.1); lib/domain/receipts.ts cleans it before use.
export const receiptSchema = z.object({
  merchant: z.string().max(200).nullable(),
  date: z.string().max(20).nullable().describe("YYYY-MM-DD"),
  total: z.string().max(30).nullable().describe("Plain decimal with a dot, e.g. 23.75"),
  currency: z.string().max(3).nullable().describe("ISO 4217 code"),
});
export type RawReceipt = z.infer<typeof receiptSchema>;

// F-19 statements (R-03). Amounts are plain decimals with a dot; the instructions say how to sign them.
const decimal = z.string().max(30).nullable();
const entityCategory = z.enum([...new Set([...payorCategories, ...providerCategories])] as [
  string,
  ...string[],
]);
export const statementSchema = z.object({
  account: z
    .object({
      institution: z.string().max(200).nullable(),
      last4: z.string().max(4).nullable(),
      currency: z.string().max(3).nullable(),
      kind: z.enum(["checking", "savings", "credit_card", "other"]).nullable(),
    })
    .nullable(),
  openingBalance: decimal,
  closingBalance: decimal,
  transactions: z
    .array(
      z.object({
        date: z.string().max(10).nullable().describe("YYYY-MM-DD"),
        amount: decimal.describe("Signed: negative when money leaves the account"),
        description: z.string().max(300),
        counterparty: z.string().max(200).nullable(),
        category: entityCategory
          .nullable()
          .describe("Payor category for money in, provider category for money out"),
      }),
    )
    .max(600),
});

const column = z.number().int().min(0).max(99).nullable();
export const mappingSchema = z.object({
  hasHeader: z.boolean(),
  dateColumn: column,
  dateFormat: z.enum(["YYYY-MM-DD", "MM/DD/YYYY", "DD/MM/YYYY", "DD.MM.YYYY", "other"]),
  descriptionColumn: column,
  amountColumn: column.describe(
    "One signed amount column, or null when there are withdrawal/deposit columns",
  ),
  withdrawalColumn: column,
  depositColumn: column,
  decimalSeparator: z.enum([".", ","]),
  negativeAmountMeans: z.enum(["money_out", "money_in"]),
  currency: z.string().max(3).nullable(),
  typeColumn: column.describe(
    "With one unsigned amount column: the column saying debit or credit (DR/CR, Debit/Credit), else null",
  ),
});

export const counterpartiesSchema = z.object({
  items: z
    .array(
      z.object({
        index: z.number().int().min(0),
        counterparty: z.string().max(200).nullable(),
        category: entityCategory.nullable(),
      }),
    )
    .max(400),
});
// D-134: what the agent knows or reads about each payor, provider or bank; lib/domain/brandDetails.ts checks it.
export const brandDetailsSchema = z.object({
  items: z
    .array(
      z.object({
        index: z.number().int().min(0),
        website: z.string().max(200).nullable().describe("Official website host, e.g. starbucks.com"),
        country: z.string().max(2).nullable().describe("ISO 3166-1 alpha-2 code"),
        city: z.string().max(60).nullable().describe("Only when printed on the lines"),
        state: z.string().max(3).nullable().describe("State code, only when printed on the lines"),
      }),
    )
    .max(100),
});
export type NamedCounterparty = { counterparty: string | null; category: string | null };

export interface DocumentExtractorPort {
  readReceipt(input: {
    image: Uint8Array;
    mediaType: string;
  }): Promise<{ receipt: RawReceipt; usage: AgentUsage }>;
  // One PDF (or a chunk of its pages).
  readStatement(input: {
    pdf: Uint8Array;
    fileName: string;
  }): Promise<{ statement: RawStatement; usage: AgentUsage }>;
  // The first rows of a spreadsheet as text.
  mapColumns(input: { sample: string }): Promise<{ mapping: ColumnMapping; usage: AgentUsage }>;
  // Who each spreadsheet line was paid to or from, with a category, in the same order.
  nameCounterparties(input: {
    lines: { description: string; direction: "in" | "out" }[];
  }): Promise<{ names: NamedCounterparty[]; usage: AgentUsage }>;
  // Website, country and city of each, in the same order (unchecked).
  brandDetails(input: { items: BrandItem[] }): Promise<{ details: RawBrandDetails[]; usage: AgentUsage }>;
}

// Same-domain service call, signed with the service token (as AG-08).
function eveClient(): Client {
  return new Client({
    baseUrl: `${requireEnv("APP_URL")}/eve/${AGENT_NAME}`,
    auth: { bearer: requireEnv("EVE_SERVICE_TOKEN") },
    redirect: "error",
  });
}

type Content = Parameters<Awaited<ReturnType<Client["sessions"]["create"]>>["session"]["send"]>[0];

async function ask<T>(content: Content, schema: z.ZodType<T>): Promise<{ data: T; usage: AgentUsage }> {
  const { session } = await eveClient().sessions.create();
  const response = await session.send<T>(content, { outputSchema: schema });
  const usage: AgentUsage = { tokensIn: 0, tokensOut: 0 };
  let data: T | undefined;
  for await (const event of response.stream()) {
    if (event.type === "usage.recorded") {
      usage.tokensIn += event.data.usage.inputTokens;
      usage.tokensOut += event.data.usage.outputTokens;
    }
    if (event.type === "content.completed" && event.data.kind === "result") data = event.data.value as T;
  }
  const result = await response.result();
  if (result.status === "failed") throw new Error(`[agents/${AGENT_NAME}] ${result.error.message}`);
  const parsed = schema.safeParse(data ?? result.data);
  if (!parsed.success) throw new Error(`[agents/${AGENT_NAME}] invalid structured output`);
  return { data: parsed.data, usage };
}

const NOTHING_KNOWN: RawBrandDetails = { website: null, country: null, city: null, state: null };

const eveExtractor: DocumentExtractorPort = {
  async readReceipt({ image, mediaType }) {
    const { data, usage } = await ask(
      [
        { type: "text", text: "[Read this receipt: merchant, date, total paid and currency.]" },
        { type: "file", mediaType, filename: "receipt", data: image },
      ],
      receiptSchema,
    );
    return { receipt: data, usage };
  },
  async readStatement({ pdf }) {
    const { data, usage } = await ask(
      [
        {
          type: "text",
          text: "[Read this bank or card statement: the account, the balances and every transaction, with its counterparty and category.]",
        },
        { type: "file", mediaType: "application/pdf", filename: "statement.pdf", data: pdf },
      ],
      statementSchema,
    );
    return { statement: data, usage };
  },
  async mapColumns({ sample }) {
    const { data, usage } = await ask(
      [
        {
          type: "text",
          text: `[Map the columns of this statement spreadsheet. First rows, cells separated by " | ":]\n${sample}`,
        },
      ],
      mappingSchema,
    );
    return { mapping: data, usage };
  },
  async nameCounterparties({ lines }) {
    const list = lines
      .map((l, i) => `${i}. (${l.direction === "in" ? "money in" : "money out"}) ${l.description}`)
      .join("\n");
    const { data, usage } = await ask(
      [
        {
          type: "text",
          text: `[Name the counterparty and category of each statement line. Answer every index:]\n${list}`,
        },
      ],
      counterpartiesSchema,
    );
    const names: NamedCounterparty[] = lines.map(() => ({ counterparty: null, category: null }));
    for (const item of data.items)
      if (item.index < names.length)
        names[item.index] = { counterparty: item.counterparty, category: item.category };
    return { names, usage };
  },
  async brandDetails({ items }) {
    const list = items
      .map((item, i) => {
        const lines = item.descriptions.slice(0, DETAILS_SAMPLES).map((d) => d.slice(0, 120));
        return `${i}. (${item.kind}${item.category ? `, ${item.category}` : ""}) ${item.name.slice(0, 120)}${
          lines.length ? ` | lines: ${lines.join(" ; ")}` : ""
        }`;
      })
      .join("\n");
    const { data, usage } = await ask(
      [
        {
          type: "text",
          text: `[Give the website, country and city of each payor, provider or bank. Answer every index:]\n${list}`,
        },
      ],
      brandDetailsSchema,
    );
    const details = items.map((): RawBrandDetails => ({ ...NOTHING_KNOWN }));
    for (const { index, ...d } of data.items) if (index < details.length) details[index] = d;
    return { details, usage };
  },
};

// Tests (D-079): no model. A test image may carry "RECEIPT:{json}" after its image data to choose the
// fields; "[unreadable]" returns nothing readable; "[simulate-failure]" throws. Otherwise a sample.
// Statements: a test PDF carries "STATEMENT:{json}" (a RawStatement on one line); spreadsheets are mapped
// from their header names; counterparties are the description's first words.
export const FAKE_RECEIPT: RawReceipt = {
  merchant: "Corner Bakery",
  date: "2027-03-14",
  total: "23.75",
  currency: "USD",
};
const EMPTY: RawReceipt = { merchant: null, date: null, total: null, currency: null };

const HEADER_HINTS = {
  date: /^(date|fecha|datum|transaction date|trans\.? date|posted|booking date)/i,
  description: /(description|concepto|details|memo|payee|narrative|merchant)/i,
  amount: /^(amount|importe|betrag|value)/i,
  withdrawal: /(withdrawal|debit|money out|cargo|paid out)/i,
  deposit: /(deposit|credit|money in|abono|paid in)/i,
  type: /^(type|transaction type|dr\/cr|cr\/dr|debit\/credit|tipo)$/i,
};

function fakeMapping(sample: string): ColumnMapping {
  if (sample.includes("[simulate-failure]")) throw new Error("[agents/fake] simulated failure");
  const lines = sample.split("\n").map((l) => l.split(" | "));
  const header = lines[0] ?? [];
  const find = (re: RegExp) => {
    const i = header.findIndex((h) => re.test(h.trim()));
    return i >= 0 ? i : null;
  };
  const amountColumn = find(HEADER_HINTS.amount);
  const firstDate = lines[1]?.[find(HEADER_HINTS.date) ?? 0] ?? "";
  const first = Number(firstDate.split(/[/.-]/)[0]);
  const dateFormat = /^\d{4}-/.test(firstDate)
    ? "YYYY-MM-DD"
    : firstDate.includes(".")
      ? "DD.MM.YYYY"
      : first > 12 || /;/.test(sample)
        ? "DD/MM/YYYY"
        : "MM/DD/YYYY";
  return {
    hasHeader: true,
    dateColumn: find(HEADER_HINTS.date),
    dateFormat,
    descriptionColumn: find(HEADER_HINTS.description),
    amountColumn,
    typeColumn: amountColumn === null ? null : find(HEADER_HINTS.type),
    withdrawalColumn: amountColumn === null ? find(HEADER_HINTS.withdrawal) : null,
    depositColumn: amountColumn === null ? find(HEADER_HINTS.deposit) : null,
    decimalSeparator: /\d,\d{2}(\s|\||$)/m.test(
      lines
        .slice(1)
        .map((l) => l.join(" | "))
        .join("\n"),
    )
      ? ","
      : ".",
    negativeAmountMeans: "money_out",
    currency: null,
  };
}

function fakeName(description: string): string | null {
  const words = description
    .replace(/[#*]\S*/g, " ")
    .replace(/\d+/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2);
  if (words.length === 0) return null;
  return words.map((w) => w[0]!.toUpperCase() + w.slice(1).toLowerCase()).join(" ");
}

export const FAKE_STATEMENT: RawStatement = {
  account: { institution: "Northwind Bank", last4: "4821", currency: "USD", kind: "checking" },
  openingBalance: "1000.00",
  closingBalance: "1060.00",
  transactions: [
    {
      date: "2027-02-01",
      amount: "100.00",
      description: "ACME PAYROLL",
      counterparty: "Acme Corp",
      category: "employer",
    },
    {
      date: "2027-02-03",
      amount: "-40.00",
      description: "CORNER MARKET",
      counterparty: "Corner Market",
      category: "groceries",
    },
  ],
};

const fakeExtractor: DocumentExtractorPort = {
  async readReceipt({ image }) {
    const text = Buffer.from(image).toString("latin1");
    if (text.includes("[simulate-failure]")) throw new Error("[agents/fake] simulated failure");
    const usage = { tokensIn: 0, tokensOut: 0 };
    if (text.includes("[unreadable]")) return { receipt: EMPTY, usage };
    const marker = text.indexOf("RECEIPT:");
    if (marker >= 0) {
      const json = text.slice(marker + "RECEIPT:".length).split("\n")[0] ?? "";
      const parsed = receiptSchema.safeParse(JSON.parse(json));
      if (parsed.success) return { receipt: parsed.data, usage };
    }
    return { receipt: FAKE_RECEIPT, usage };
  },
  async readStatement({ pdf }) {
    const text = Buffer.from(pdf).toString("latin1");
    if (text.includes("[simulate-failure]")) throw new Error("[agents/fake] simulated failure");
    const usage = { tokensIn: 0, tokensOut: 0 };
    const marker = text.indexOf("STATEMENT:");
    if (marker >= 0) {
      const json = text.slice(marker + "STATEMENT:".length).split("\n")[0] ?? "";
      return { statement: statementSchema.parse(JSON.parse(json)) as RawStatement, usage };
    }
    return { statement: FAKE_STATEMENT, usage };
  },
  async mapColumns({ sample }) {
    return { mapping: fakeMapping(sample), usage: { tokensIn: 0, tokensOut: 0 } };
  },
  async nameCounterparties({ lines }) {
    return {
      names: lines.map((l) => ({ counterparty: fakeName(l.description), category: null })),
      usage: { tokensIn: 0, tokensOut: 0 },
    };
  },
  // Knows only the made-up "Northstar" brand, and reads its city from a line ending in "CITY ST".
  async brandDetails({ items }) {
    if (items.some((item) => item.name.includes("[simulate-failure]")))
      throw new Error("[agents/fake] simulated failure");
    return {
      details: items.map((item) => {
        if (!/^northstar/i.test(item.name)) return { ...NOTHING_KNOWN };
        const place = item.descriptions[0]?.match(/ ([A-Z]+) ([A-Z]{2})$/);
        return {
          website: "https://www.northstar.example/",
          country: "US",
          city: place?.[1] ?? null,
          state: place?.[2] ?? null,
        };
      }),
      usage: { tokensIn: 0, tokensOut: 0 },
    };
  },
};

export function documentExtractor(): DocumentExtractorPort {
  return isFakeMode() ? fakeExtractor : eveExtractor;
}
