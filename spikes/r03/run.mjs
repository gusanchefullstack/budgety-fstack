// R-03 spike runner (D-101). Sends each fixture to Haiku through the document-extractor agent (the
// production path) and scores the answer against <name>.answers.json. PDFs are read whole; CSVs send the
// header and 8 rows, the model maps the columns and code parses every row (architecture § 7: the AI only
// maps columns). Needs `pnpm dev` running in real mode. Run: node spikes/r03/run.mjs [folder]
// The default folder is spikes/r03/fixtures; real statements go in spikes/r03/real/ (git-ignored), and
// without an answers file they are only printed.
import { existsSync, readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { Client } from "eve/client";
import { z } from "zod";

for (const f of [".env.local", ".env.development.local"])
  for (const line of readFileSync(f, "utf8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) process.env[m[1]] = m[2].replace(/^"|"$/g, "");
  }

const dec = z.string().max(30).nullable();
const statementSchema = z.object({
  account: z
    .object({
      institution: z.string().max(200).nullable(),
      last4: z.string().max(4).nullable(),
      currency: z.string().max(3).nullable(),
      kind: z.enum(["checking", "savings", "credit_card", "other"]).nullable(),
    })
    .nullable(),
  period: z.object({ from: z.string().max(10).nullable(), to: z.string().max(10).nullable() }).nullable(),
  openingBalance: dec,
  closingBalance: dec,
  transactions: z
    .array(
      z.object({
        date: z.string().max(10).nullable(),
        amount: dec.describe("Signed: negative leaves the account"),
        description: z.string().max(300),
        counterparty: z.string().max(200).nullable(),
      }),
    )
    .max(500),
});
const col = z.number().int().min(0).max(50).nullable();
const mappingSchema = z.object({
  hasHeader: z.boolean(),
  dateColumn: col,
  dateFormat: z.enum(["YYYY-MM-DD", "MM/DD/YYYY", "DD/MM/YYYY", "DD.MM.YYYY", "other"]),
  descriptionColumn: col,
  amountColumn: col.describe("One signed amount column, or null when there are withdrawal/deposit columns"),
  withdrawalColumn: col,
  depositColumn: col,
  decimalSeparator: z.enum([".", ","]),
  negativeAmountMeans: z.enum(["money_out", "money_in"]),
  currency: z.string().max(3).nullable(),
});

const client = new Client({
  baseUrl: `${process.env.APP_URL}/eve/document-extractor`,
  auth: { bearer: process.env.EVE_SERVICE_TOKEN },
  redirect: "error",
});
async function ask(content, outputSchema) {
  const started = Date.now();
  const { session } = await client.sessions.create();
  const response = await session.send(content, { outputSchema });
  const usage = { in: 0, out: 0 };
  let data;
  for await (const e of response.stream()) {
    if (e.type === "usage.recorded") {
      usage.in += e.data.usage.inputTokens;
      usage.out += e.data.usage.outputTokens;
    }
    if (e.type === "content.completed" && e.data.kind === "result") data = e.data.value;
  }
  const result = await response.result();
  if (result.status === "failed") throw new Error(result.error.message);
  return { data: outputSchema.parse(data ?? result.data), usage, ms: Date.now() - started };
}

// CSV parsing in code (quotes, ; or , delimiter). The real importer will do the same for XLSX rows.
function parseCsv(text) {
  const delim = (text.split("\n")[0].match(/;/g) ?? []).length > 0 ? ";" : ",";
  return text
    .trim()
    .split("\n")
    .map((line) => {
      const cells = [];
      let cur = "",
        q = false;
      for (const ch of line) {
        if (ch === '"') q = !q;
        else if (ch === delim && !q) {
          cells.push(cur);
          cur = "";
        } else cur += ch;
      }
      cells.push(cur);
      return cells.map((c) => c.trim());
    });
}
const num = (s, sep) =>
  s ? Number(sep === "," ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "")) : null;
function toIso(s, fmt) {
  const p = s.split(/[/.-]/);
  if (fmt === "YYYY-MM-DD") return s;
  if (fmt === "MM/DD/YYYY") return `${p[2]}-${p[0]}-${p[1]}`;
  return `${p[2]}-${p[1]}-${p[0]}`;
}
function applyMapping(rows, m) {
  return rows.slice(m.hasHeader ? 1 : 0).map((r) => {
    let amount;
    if (m.amountColumn !== null) {
      amount = num(r[m.amountColumn], m.decimalSeparator);
      if (m.negativeAmountMeans === "money_in") amount = -amount;
    } else {
      const w = num(r[m.withdrawalColumn], m.decimalSeparator) ?? 0;
      const d = num(r[m.depositColumn], m.decimalSeparator) ?? 0;
      amount = Math.round((d - Math.abs(w)) * 100) / 100;
    }
    return {
      date: toIso(r[m.dateColumn], m.dateFormat),
      amount: String(amount),
      description: r[m.descriptionColumn],
      counterparty: null,
    };
  });
}

const norm = (s) =>
  (s ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const cents = (v) => (v === null || v === undefined || v === "" ? null : Math.round(Number(v) * 100));
function score(got, want, { counterparty }) {
  const pool = want.transactions.map((t, i) => ({ ...t, i, used: false }));
  let exact = 0,
    signFlip = 0,
    desc = 0,
    cp = 0,
    cpTotal = 0;
  const extra = [];
  for (const g of got.transactions) {
    const key = (t) => t.date === g.date && cents(t.amount) === cents(g.amount);
    let hit =
      pool.find((t) => !t.used && key(t) && norm(t.description) === norm(g.description)) ??
      pool.find((t) => !t.used && key(t));
    if (hit) exact++;
    else {
      hit = pool.find((t) => !t.used && t.date === g.date && cents(t.amount) === -cents(g.amount));
      if (hit) signFlip++;
    }
    if (!hit) {
      extra.push(g);
      continue;
    }
    hit.used = true;
    if (norm(hit.description) === norm(g.description)) desc++;
    if (counterparty) {
      cpTotal++;
      const a = norm(hit.counterparty),
        b = norm(g.counterparty);
      if (a === b || (a && b && (a.includes(b) || b.includes(a)))) cp++;
    }
  }
  const missed = pool.filter((t) => !t.used);
  const acct = got.account ?? {};
  return {
    expected: want.transactions.length,
    returned: got.transactions.length,
    exactDateAndAmount: exact,
    signFlipped: signFlip,
    missed: missed.length,
    extra: extra.length,
    descriptionExact: desc,
    counterpartyMatch: counterparty ? `${cp}/${cpTotal}` : "n/a",
    account: counterparty
      ? {
          institution: norm(acct.institution) === norm(want.account.institution),
          last4: acct.last4 === want.account.last4,
          currency: acct.currency === want.account.currency,
          kind: acct.kind === want.account.kind,
          period: got.period?.from === want.period.from && got.period?.to === want.period.to,
          opening: cents(got.openingBalance) === cents(want.openingBalance),
          closing: cents(got.closingBalance) === cents(want.closingBalance),
        }
      : undefined,
    samples: { missed: missed.slice(0, 3), extra: extra.slice(0, 3) },
  };
}

const dir = process.argv[2] ?? "spikes/r03/fixtures";
const report = [];
for (const file of readdirSync(dir)
  .filter((f) => /\.(pdf|csv)$/.test(f))
  .sort()) {
  const path = `${dir}/${file}`;
  const answersPath = path.replace(/\.(pdf|csv)$/, ".answers.json");
  const want = existsSync(answersPath) ? JSON.parse(readFileSync(answersPath, "utf8")) : null;
  try {
    let got, usage, ms;
    if (file.endsWith(".pdf")) {
      ({
        data: got,
        usage,
        ms,
      } = await ask(
        [
          {
            type: "text",
            text: "[Read this bank or card statement: the account, period, balances and every transaction.]",
          },
          {
            type: "file",
            mediaType: "application/pdf",
            filename: file,
            data: new Uint8Array(readFileSync(path)),
          },
        ],
        statementSchema,
      ));
    } else {
      const rows = parseCsv(readFileSync(path, "utf8"));
      const sample = rows
        .slice(0, 9)
        .map((r) => r.join(" | "))
        .join("\n");
      let mapping;
      ({
        data: mapping,
        usage,
        ms,
      } = await ask(
        [
          {
            type: "text",
            text: `[Map the columns of this statement spreadsheet. First rows, cells separated by " | ":]\n${sample}`,
          },
        ],
        mappingSchema,
      ));
      got = { account: null, period: null, transactions: applyMapping(rows, mapping) };
      got.mapping = mapping;
    }
    const cost = (usage.in * 0.1 + usage.out * 0.5) / 1e6;
    const line = {
      file,
      tokensIn: usage.in,
      tokensOut: usage.out,
      costUsd: +cost.toFixed(6),
      seconds: +(ms / 1000).toFixed(1),
    };
    if (want) Object.assign(line, score(got, want, { counterparty: file.endsWith(".pdf") }));
    else line.result = got;
    if (got.mapping) line.mapping = got.mapping;
    report.push(line);
    console.log(JSON.stringify(line, null, 1));
  } catch (e) {
    report.push({ file, error: String(e.message ?? e) });
    console.log(file, "ERROR", e.message ?? e);
  }
}
mkdirSync("spikes/r03/results", { recursive: true });
const outFile = `spikes/r03/results/${new Date().toISOString().slice(0, 19).replace(/:/g, "")}.json`;
writeFileSync(outFile, JSON.stringify(report, null, 2) + "\n");
console.log("saved", outFile);
