import "server-only";
import { randomUUID } from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import { PDFDocument } from "pdf-lib";
import { readSheet } from "read-excel-file/node";
import { account, payor, provider } from "@/db/schema";
import { AGENT_NAME, documentExtractor, type AgentUsage } from "@/lib/agents/documentExtractor";
import { captureServerEvent } from "@/lib/analytics/server";
import type { Database } from "@/lib/data/db";
import { clearImportFile, existingKeysFor, failImport, getImportJob, saveStaging } from "@/lib/data/imports";
import { addToAppCounter, getAppCounter, writeAgentLog } from "@/lib/data/usage";
import { AI_PAUSED_MESSAGE, aiSpendKey, costUsd, isOverCap, monthlyCapUsd } from "@/lib/domain/aiBudget";
import { findBrandDetails } from "@/lib/agents/brandDetails";
import { DETAILS_MAX, hasDetails, type BrandItem } from "@/lib/domain/brandDetails";
import type { IsoDate } from "@/lib/domain/dates";
import { sniffStatement, statementKind, STATEMENT_MAX_BYTES, type StatementKind } from "@/lib/domain/imports";
import {
  applyMapping,
  cleanStatement,
  decodeText,
  dedupeKey,
  matchAccount,
  mergeChunks,
  newEntityItems,
  pageChunks,
  parseCsv,
  mappingFailureDetail,
  sampleText,
  sheetCellText,
  stage,
  suggestedAccountName,
  tableRows,
  withOccurrences,
  type Extracted,
  type Staged,
} from "@/lib/domain/statements";
import { deletePathname, readPrivateBytes } from "@/lib/integrations/blob";

export const UNREADABLE_FILE = "We couldn't read this file";

// Per-request cost and an agent_logs row (no amounts or descriptions in the log, architecture § 9).
async function meter(
  db: Database,
  userId: string,
  runId: string,
  step: string,
  usage: AgentUsage,
  summary: Record<string, string | number | boolean | null | Record<string, number | null>>,
): Promise<void> {
  const cost = costUsd(usage.tokensIn, usage.tokensOut);
  await addToAppCounter(db, aiSpendKey(new Date()), cost);
  await writeAgentLog(db, {
    userId,
    agent: AGENT_NAME,
    runId,
    level: "info",
    message: `statement ${step}`,
    inputSummary: { kind: "statement", step, ...summary },
    tokensIn: usage.tokensIn,
    tokensOut: usage.tokensOut,
    costUsd: cost,
  });
}

async function pool<T, R>(
  items: T[],
  size: number,
  fn: (item: T) => Promise<R>,
): Promise<PromiseSettledResult<R>[]> {
  const results: PromiseSettledResult<R>[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        try {
          results[i] = { status: "fulfilled", value: await fn(items[i]!) };
        } catch (reason) {
          results[i] = { status: "rejected", reason };
        }
      }
    }),
  );
  return results;
}

// R-03: a PDF goes to the model in chunks of ≤ 5 pages, read in parallel; a chunk that fails makes the
// result partial (AC-19.7).
async function readPdf(db: Database, userId: string, runId: string, bytes: Uint8Array, fileName: string) {
  let chunks: Uint8Array[] = [bytes];
  try {
    const source = await PDFDocument.load(bytes, { ignoreEncryption: true });
    const groups = pageChunks(source.getPageCount());
    if (groups.length > 1)
      chunks = await Promise.all(
        groups.map(async (pages) => {
          const part = await PDFDocument.create();
          for (const page of await part.copyPages(source, pages)) part.addPage(page);
          return part.save();
        }),
      );
  } catch {
    // Not splittable (or not parseable here): the model gets the whole file.
  }
  const extractor = documentExtractor();
  const results = await pool(chunks, 4, async (pdf) => {
    const { statement, usage } = await extractor.readStatement({ pdf, fileName });
    await meter(db, userId, runId, "pdf", usage, { pages: chunks.length > 1 ? 5 : 0, bytes: pdf.length });
    return cleanStatement(statement);
  });
  return mergeChunks(results.map((r) => (r.status === "fulfilled" ? r.value : null)));
}

// CSV/XLSX: parsed in code; the model only maps the columns from the first rows, then names the
// counterparties of the distinct lines (architecture § 7; D-104).
async function readSpreadsheet(
  db: Database,
  userId: string,
  runId: string,
  kind: "csv" | "xlsx",
  bytes: Uint8Array,
): Promise<{ extracted: Extracted; currency: string | null; detail: string | null }> {
  const rows =
    kind === "csv"
      ? parseCsv(decodeText(bytes))
      : (await readSheet(Buffer.from(bytes), 1, { parseNumber: (s: string) => s }))
          .map((row) => row.map(sheetCellText))
          .filter((row) => row.some((c) => c !== ""));
  const table = tableRows(rows);
  if (table.length < 2) throw new Error("no rows");
  const extractor = documentExtractor();
  const { mapping, usage } = await extractor.mapColumns({ sample: sampleText(table) });
  const mapped = applyMapping(table, mapping);
  // The mapping's outcome, without contents: enough to tell from the log why a file read nothing.
  await meter(db, userId, runId, "columns", usage, {
    rows: rows.length,
    format: kind,
    preamble: rows.length - table.length,
    failure: mapped.failure,
    columns: {
      type: mapping.typeColumn ?? null,
      date: mapping.dateColumn,
      description: mapping.descriptionColumn,
      amount: mapping.amountColumn,
      withdrawal: mapping.withdrawalColumn,
      deposit: mapping.depositColumn,
    },
    dateFormat: mapping.dateFormat,
    dateFormatUsed: mapped.dateFormat,
    read: mapped.rows.length,
    unreadable: mapped.unreadable,
  });

  // One line per distinct description and direction, in batches.
  const lines = new Map<string, { description: string; direction: "in" | "out" }>();
  for (const r of mapped.rows) {
    const direction = r.cents > 0 ? "in" : "out";
    lines.set(`${direction}|${r.description}`, { description: r.description.slice(0, 120), direction });
  }
  const list = [...lines.entries()].slice(0, 600);
  const batches: (typeof list)[] = [];
  for (let i = 0; i < list.length; i += 150) batches.push(list.slice(i, i + 150));
  const named = await pool(batches, 4, async (batch) => {
    const { names, usage: u } = await extractor.nameCounterparties({ lines: batch.map(([, l]) => l) });
    await meter(db, userId, runId, "counterparties", u, { lines: batch.length });
    return batch.map(([key], i) => [key, names[i]!] as const);
  });
  const byKey = new Map(named.flatMap((r) => (r.status === "fulfilled" ? r.value : [])));
  const rowsNamed = mapped.rows.map((r) => {
    const n = byKey.get(`${r.cents > 0 ? "in" : "out"}|${r.description}`);
    return { ...r, counterparty: n?.counterparty?.trim() || null, category: n?.category ?? null };
  });
  return {
    extracted: {
      account: null,
      openingCents: null,
      rows: rowsNamed,
      unreadable: mapped.unreadable,
      partial: mapped.unreadable > 0 || named.some((r) => r.status === "rejected"),
    },
    currency: mapping.currency && /^[A-Z]{3}$/.test(mapping.currency) ? mapping.currency : null,
    detail: mapped.failure
      ? mappingFailureDetail(mapped.failure, mapping.hasHeader ? (table[0] ?? null) : null, mapping)
      : null,
  };
}

// D-134: website, country and city for the new payors and providers, and the country of a new account's bank
// (returned). Extra information only: when it can't be found the import goes on without it.
async function addDetails(
  db: Database,
  userId: string,
  runId: string,
  result: Staged,
  institution: string | null,
): Promise<string | null> {
  try {
    const items = newEntityItems(result).slice(0, DETAILS_MAX);
    const bank: BrandItem[] = institution
      ? [{ kind: "bank", name: institution, category: null, descriptions: [] }]
      : [];
    const { details } = await findBrandDetails(db, userId, [...bank, ...items], runId);
    const byKey = new Map(items.map((item, i) => [item.key, details[bank.length + i]!]));
    for (const e of result.entities) {
      const d = byKey.get(e.key);
      if (!d) continue;
      e.detailsChecked = true;
      if (hasDetails(d)) e.details = d;
    }
    return bank.length ? (details[0]?.country ?? null) : null;
  } catch (error) {
    console.error("[imports/addDetails]", error instanceof Error ? error.message : "unknown error");
    return null;
  }
}

async function defaultCurrency(db: Database, userId: string): Promise<string> {
  const [latest] = await db
    .select({ currency: account.currency })
    .from(account)
    .where(and(eq(account.userId, userId), isNull(account.archivedAt)))
    .orderBy(desc(account.createdAt))
    .limit(1);
  return latest?.currency ?? "USD";
}

// Reads the uploaded file of an import and stages its review. Runs after the upload response (S-20
// "Extracting"); the file is deleted when it ends, whatever happens (AC-19.5).
export async function runImport(
  db: Database,
  userId: string,
  jobId: string,
  uploadDate: IsoDate,
): Promise<void> {
  const job = await getImportJob(db, userId, jobId);
  if (!job || job.status !== "extracting" || !job.blobPathname) return;
  const pathname = job.blobPathname;
  const runId = randomUUID();
  const kind = statementKind(job.fileName) as StatementKind | null;
  try {
    if (
      isOverCap(
        await getAppCounter(db, aiSpendKey(new Date())),
        monthlyCapUsd(process.env.AI_MONTHLY_CAP_USD),
      )
    ) {
      await failImport(db, jobId, AI_PAUSED_MESSAGE);
      return;
    }
    const bytes = await readPrivateBytes(pathname);
    if (
      !kind ||
      !bytes ||
      bytes.length === 0 ||
      bytes.length > STATEMENT_MAX_BYTES ||
      !sniffStatement(kind, bytes)
    ) {
      await failImport(db, jobId, UNREADABLE_FILE);
      return;
    }

    let extracted: Extracted;
    let currency: string | null = null;
    let detail: string | null = null;
    if (kind === "pdf") {
      extracted = await readPdf(db, userId, runId, bytes, job.fileName);
      currency = extracted.account?.currency ?? null;
    } else {
      ({ extracted, currency, detail } = await readSpreadsheet(db, userId, runId, kind, bytes));
    }
    captureServerEvent(userId, "agent_run", { agent: "AG-07", trigger: "on_demand" });
    if (extracted.rows.length === 0) {
      await failImport(db, jobId, UNREADABLE_FILE, detail ?? undefined);
      return;
    }

    const detected = {
      institution: extracted.account?.institution ?? null,
      last4: extracted.account?.last4 ?? null,
      currency: currency ?? (await defaultCurrency(db, userId)),
    };
    const [accounts, payors, providers] = await Promise.all([
      db
        .select()
        .from(account)
        .where(and(eq(account.userId, userId), isNull(account.archivedAt))),
      db
        .select({ id: payor.id, name: payor.name })
        .from(payor)
        .where(and(eq(payor.userId, userId), isNull(payor.archivedAt))),
      db
        .select({ id: provider.id, name: provider.name })
        .from(provider)
        .where(and(eq(provider.userId, userId), isNull(provider.archivedAt))),
    ]);
    const dates = extracted.rows.map((r) => r.date).sort();
    const from = dates[0]!;
    const to = dates[dates.length - 1]!;
    let match = matchAccount(detected, accounts);
    let keys = match ? await existingKeysFor(db, match.id, from, to) : new Set<string>();
    // Nothing on the file says which account it is (most CSVs): the account that already holds the most
    // of these rows is the one, so a statement imported twice shows its duplicates (AC-19.3).
    if (!match) {
      const fileKeys = withOccurrences(extracted.rows.map((r) => dedupeKey(r.date, r.cents, r.description)));
      let best = 0;
      for (const candidate of accounts.filter((a) => a.currency === detected.currency)) {
        const have = await existingKeysFor(db, candidate.id, from, to);
        const overlap = fileKeys.filter((k) => have.has(k)).length;
        if (overlap > best) {
          best = overlap;
          match = candidate;
          keys = have;
        }
      }
    }
    const result = stage(extracted, { uploadDate, payors, providers, existingKeys: keys });
    const country = await addDetails(db, userId, runId, result, match ? null : detected.institution);
    await saveStaging(db, jobId, {
      account: {
        ...detected,
        country,
        kind: extracted.account?.kind ?? "other",
        suggestedName: suggestedAccountName(detected, job.fileName),
        matchId: match?.id ?? null,
        openingCents: extracted.openingCents,
      },
      result,
      counts: {
        transactions: result.rows.length,
        duplicates: result.rows.filter((r) => r.duplicate).length,
        tooOld: result.tooOld,
        unreadable: extracted.unreadable,
        partial: extracted.partial,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown error";
    console.error("[imports/runImport]", message);
    await writeAgentLog(db, {
      userId,
      agent: AGENT_NAME,
      runId,
      level: "error",
      message: "statement extraction failed",
      inputSummary: { kind: "statement", format: kind ?? "unknown" },
      error: message,
    }).catch(() => undefined);
    await failImport(db, jobId, UNREADABLE_FILE).catch(() => undefined);
  } finally {
    await deletePathname(pathname).catch(() => undefined);
    await clearImportFile(db, jobId).catch(() => undefined);
  }
}
