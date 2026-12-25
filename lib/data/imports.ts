import "server-only";
import type { FinishedImport } from "@/lib/domain/dashboard";
import { createHash } from "node:crypto";
import { and, asc, count, desc, eq, gte, inArray, isNotNull, isNull, lte, or } from "drizzle-orm";
import type { Database } from "@/lib/data/db";
import type { Tx } from "@/lib/data/budgets";
import { account, importJob, importRow, payor, provider, transaction, type ImportCounts } from "@/db/schema";
import type { ImportJob } from "@/db/schema";
import {
  confirmTransactions,
  joinAsTransfer,
  shiftBalance,
  statementStart,
  transferHalves,
  transfersOn,
} from "@/lib/data/transactions";
import { NO_DETAILS, placeAddress, type BrandDetails } from "@/lib/domain/brandDetails";
import { matchProvider, normalizeMerchant } from "@/lib/domain/receipts";
import { addDays, type IsoDate } from "@/lib/domain/dates";
import { payorCategories, type AccountType, type PayorCategory } from "@/lib/domain/entities";
import type {
  AccountKind,
  ImportEntity,
  ImportReview,
  ImportSummary,
  ImportTransaction,
} from "@/lib/domain/imports";
import { providerCategories, type ProviderCategory } from "@/lib/domain/providers";
import { dedupeKey, existingKeys, matchAccount, withOccurrences, type Staged } from "@/lib/domain/statements";
import {
  looksLikeTransfer,
  pairUp,
  PICKED_WINDOW_DAYS,
  transferSides,
  type TransferChoice,
} from "@/lib/domain/transfers";

// F-19 data layer: the import job, its staged rows (D-102) and the confirm step (AC-19.2, AC-19.3).

export const UPLOADS_PER_HOUR = 20;

export type StagedAccount = {
  institution: string | null;
  last4: string | null;
  currency: string;
  kind: AccountType;
  suggestedName: string;
  matchId: string | null;
  openingCents: number | null;
  // D-134: the bank's country, for a new account.
  country?: string | null;
  // F-20: the Plaid account, and its balance now (cents, ours: negative when owed).
  plaidAccountId?: string | null;
  currentCents?: number | null;
};

type TxPayload = {
  date: IsoDate;
  cents: number;
  description: string;
  entityKey: string | null;
  dedupeKey: string;
  plaidId?: string;
};
type EntityPayload = {
  key: string;
  name: string;
  category: string;
  matchId: string | null;
  matchName: string | null;
  count: number;
  details?: BrandDetails;
  detailsChecked?: boolean;
};

export function hashKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

// Architecture § 6: 20 uploads an hour per user.
export async function createImportJob(
  db: Database,
  userId: string,
  input: { fileName: string; blobPathname: string },
): Promise<{ id: string } | "rate_limited"> {
  const since = new Date(Date.now() - 60 * 60 * 1000);
  const [recent] = await db
    .select({ n: count() })
    .from(importJob)
    .where(and(eq(importJob.userId, userId), gte(importJob.createdAt, since)));
  if ((recent?.n ?? 0) >= UPLOADS_PER_HOUR) return "rate_limited";
  const [row] = await db
    .insert(importJob)
    .values({ userId, fileName: input.fileName.slice(0, 200), blobPathname: input.blobPathname })
    .returning({ id: importJob.id });
  if (!row) throw new Error("[data/createImportJob] insert returned no row");
  return { id: row.id };
}

export async function getImportJob(db: Database, userId: string, id: string): Promise<ImportJob | null> {
  const [row] = await db
    .select()
    .from(importJob)
    .where(and(eq(importJob.id, id), eq(importJob.userId, userId)));
  return row ?? null;
}

// The file was read (or failed): its pathname is forgotten once it is deleted (AC-19.5).
export async function clearImportFile(db: Database, id: string): Promise<void> {
  await db.update(importJob).set({ blobPathname: null }).where(eq(importJob.id, id));
}

export async function failImport(db: Database, id: string, error: string, detail?: string): Promise<void> {
  await db
    .update(importJob)
    .set({ status: "failed", error, ...(detail ? { counts: { detail } } : {}), updatedAt: new Date() })
    .where(and(eq(importJob.id, id), eq(importJob.status, "extracting")));
}

// Writes the staged review and moves the job to "review", once.
export type Staging = { account: StagedAccount; result: Staged; counts: ImportCounts };

export async function saveStaging(db: Database, id: string, staged: Staging): Promise<void> {
  await db.transaction((tx) => writeStaging(tx, id, staged));
}

// Inside a caller's transaction: the Plaid sync stages its reviews and moves its cursor together.
export async function writeStaging(tx: Tx, id: string, staged: Staging): Promise<void> {
  {
    const [job] = await tx.select().from(importJob).where(eq(importJob.id, id)).for("update");
    if (!job || job.status !== "extracting") return;
    await tx.insert(importRow).values({ importJobId: id, kind: "account", payload: staged.account });
    const entities = staged.result.entities.map((e, position) => ({
      importJobId: id,
      kind: e.kind,
      position,
      payload: {
        key: e.key,
        name: e.name,
        category: e.category,
        matchId: e.matchId,
        matchName: e.matchName,
        count: e.count,
        ...(e.details ? { details: e.details } : {}),
        ...(e.detailsChecked ? { detailsChecked: true } : {}),
      } satisfies EntityPayload,
    }));
    const rows = staged.result.rows.map((r, position) => ({
      importJobId: id,
      kind: "transaction" as const,
      position,
      payload: {
        date: r.date,
        cents: r.cents,
        description: r.description,
        entityKey: r.entityKey,
        dedupeKey: r.dedupeKey,
        ...(r.plaidId ? { plaidId: r.plaidId } : {}),
      } satisfies TxPayload,
      duplicate: r.duplicate,
      include: !r.duplicate,
    }));
    for (const chunk of [entities, ...chunked(rows, 200)])
      if (chunk.length) await tx.insert(importRow).values(chunk);
    await tx
      .update(importJob)
      .set({ status: "review", counts: staged.counts, updatedAt: new Date() })
      .where(eq(importJob.id, id));
  }
}

function chunked<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

// The signed amounts already in an account between two dates, keyed like a statement's rows.
export async function existingKeysFor(
  db: Database,
  accountId: string,
  from: IsoDate,
  to: IsoDate,
): Promise<Set<string>> {
  const rows = await db
    .select({
      date: transaction.date,
      type: transaction.type,
      accountId: transaction.accountId,
      accountAmount: transaction.accountAmount,
      toAccountAmount: transaction.toAccountAmount,
      reversalOfId: transaction.reversalOfId,
      description: transaction.description,
    })
    .from(transaction)
    .where(
      and(
        or(eq(transaction.accountId, accountId), eq(transaction.toAccountId, accountId)),
        gte(transaction.date, from),
        lte(transaction.date, to),
      ),
    )
    .orderBy(asc(transaction.date), asc(transaction.createdAt));
  return existingKeys(
    rows
      .filter((r) => !r.reversalOfId)
      .map((r) => {
        const into = r.type === "income" || (r.type === "transfer" && r.accountId !== accountId);
        const amount =
          r.type === "transfer" && r.accountId !== accountId ? r.toAccountAmount : r.accountAmount;
        const cents = Math.round(Number(amount ?? 0) * 100);
        return { date: r.date, cents: into ? cents : -cents, description: r.description };
      }),
  );
}

// The user's account a statement belongs to, with the keys it already holds between the statement's dates.
// `fileKeys` are the statement's own dedupe keys (withOccurrences).
export async function findImportAccount(
  db: Database,
  userId: string,
  detected: { institution: string | null; last4: string | null; currency: string; kind: AccountType },
  dates: IsoDate[],
  fileKeys: string[],
): Promise<{ match: { id: string; name: string } | null; keys: Set<string> }> {
  const sorted = [...dates].sort();
  const from = sorted[0];
  const to = sorted[sorted.length - 1];
  if (!from || !to) return { match: null, keys: new Set() };
  const accounts = await db
    .select()
    .from(account)
    .where(and(eq(account.userId, userId), isNull(account.archivedAt)));
  const match = matchAccount(detected, accounts);
  if (match) return { match, keys: await existingKeysFor(db, match.id, from, to) };
  // Nothing on the file says which account it is (most CSVs): the account that already holds the most
  // of these rows is the one, so a statement imported twice shows its duplicates (AC-19.3).
  let found: { match: { id: string; name: string } | null; keys: Set<string> } = {
    match: null,
    keys: new Set(),
  };
  let best = 0;
  for (const candidate of accounts.filter((a) => a.currency === detected.currency)) {
    const have = await existingKeysFor(db, candidate.id, from, to);
    const overlap = fileKeys.filter((k) => have.has(k)).length;
    if (overlap > best) {
      best = overlap;
      found = { match: candidate, keys: have };
    }
  }
  return found;
}

// D-153: several statements can wait for review at once, each staged before the others were confirmed. The
// account and the duplicates are looked up again when a review is opened, so what an earlier one created counts.
// A linked bank account keeps the match made by its Plaid id.
async function currentAccount(
  db: Database,
  userId: string,
  source: ImportJob["source"],
  staged: StagedAccount,
  txs: TxPayload[],
): Promise<{ matchId: string | null; keys: Set<string> }> {
  const dates = txs.map((t) => t.date).sort();
  if (staged.matchId || source === "plaid") {
    const keys =
      staged.matchId && dates.length
        ? await existingKeysFor(db, staged.matchId, dates[0]!, dates[dates.length - 1]!)
        : new Set<string>();
    return { matchId: staged.matchId, keys };
  }
  const { match, keys } = await findImportAccount(
    db,
    userId,
    staged,
    dates,
    txs.map((t) => t.dedupeKey),
  );
  return { matchId: match?.id ?? null, keys };
}

type Named = { id: string; name: string };

// The user's payors and providers now, to match the staged ones again (D-153).
async function currentEntities(
  db: Database | Tx,
  userId: string,
): Promise<Record<"payor" | "provider", Named[]>> {
  const payors = await db
    .select({ id: payor.id, name: payor.name })
    .from(payor)
    .where(and(eq(payor.userId, userId), isNull(payor.archivedAt)));
  const providers = await db
    .select({ id: provider.id, name: provider.name })
    .from(provider)
    .where(and(eq(provider.userId, userId), isNull(provider.archivedAt)));
  return { payor: payors, provider: providers };
}

const FAILED_SHOWN_MS = 24 * 60 * 60 * 1000;

// Imports still being read or waiting for review, plus the statements of the last day that couldn't be read:
// when several were uploaded together, a failed one must not just disappear (AC-19.7).
export async function listUnfinishedImports(db: Database, userId: string): Promise<ImportSummary[]> {
  const jobs = await db
    .select()
    .from(importJob)
    .where(
      and(
        eq(importJob.userId, userId),
        or(
          inArray(importJob.status, ["extracting", "review"]),
          and(
            eq(importJob.status, "failed"),
            eq(importJob.source, "statement"),
            gte(importJob.createdAt, new Date(Date.now() - FAILED_SHOWN_MS)),
          ),
        ),
      ),
    )
    .orderBy(desc(importJob.createdAt))
    .limit(50);
  return jobs.map(summaryOf);
}

// AC-21.1: finished imports for the dashboard's recent activity, newest first.
export async function recentImports(db: Database, userId: string, limit: number): Promise<FinishedImport[]> {
  const jobs = await db
    .select({
      id: importJob.id,
      fileName: importJob.fileName,
      counts: importJob.counts,
      updatedAt: importJob.updatedAt,
    })
    .from(importJob)
    .where(and(eq(importJob.userId, userId), eq(importJob.status, "done")))
    .orderBy(desc(importJob.updatedAt))
    .limit(limit);
  return jobs.map((j) => ({
    id: j.id,
    fileName: j.fileName,
    imported: j.counts.imported ?? 0,
    finishedAt: j.updatedAt,
  }));
}

function summaryOf(job: ImportJob): ImportSummary {
  return {
    id: job.id,
    fileName: job.fileName,
    source: job.source,
    status: job.status,
    createdAt: job.createdAt.toISOString(),
    transactionCount: job.counts.transactions ?? 0,
  };
}

const dec = (cents: number) => (Math.abs(cents) / 100).toFixed(2);

export async function getImportReview(
  db: Database,
  userId: string,
  id: string,
): Promise<ImportReview | null> {
  const job = await getImportJob(db, userId, id);
  if (!job) return null;
  const base = {
    ...summaryOf(job),
    account: null,
    accountOptions: [],
    transactions: [],
    transferAccounts: [],
    entities: [],
    partial: Boolean(job.counts.partial),
    tooOld: job.counts.tooOld ?? 0,
    imported: job.counts.imported ?? 0,
    skipped: job.counts.skipped ?? 0,
    transfers: job.counts.transfers ?? 0,
    error: job.error,
    errorDetail: job.counts.detail ?? null,
  } satisfies ImportReview;
  if (job.status !== "review") return base;

  const rows = await db
    .select()
    .from(importRow)
    .where(eq(importRow.importJobId, id))
    .orderBy(asc(importRow.kind), asc(importRow.position));
  const stored = rows.find((r) => r.kind === "account")?.payload as StagedAccount | undefined;
  if (!stored) return base;
  const txRows = rows.filter((r) => r.kind === "transaction");
  const [{ matchId, keys }, known] = await Promise.all([
    currentAccount(
      db,
      userId,
      job.source,
      stored,
      txRows.map((r) => r.payload as TxPayload),
    ),
    currentEntities(db, userId),
  ]);
  const staged = { ...stored, matchId };
  const options = await db
    .select({ id: account.id, name: account.name })
    .from(account)
    .where(and(eq(account.userId, userId), eq(account.currency, staged.currency), isNull(account.archivedAt)))
    .orderBy(account.name);
  const match = options.find((o) => o.id === staged.matchId) ?? null;
  const entityRows = rows.filter((r) => r.kind === "payor" || r.kind === "provider");
  const idByKey = new Map(entityRows.map((r) => [(r.payload as EntityPayload).key, r.id]));
  const entities: ImportEntity[] = entityRows.map((r) => {
    const p = r.payload as EntityPayload;
    const kind = r.kind as "payor" | "provider";
    const now = p.matchId ? null : matchProvider(p.name, known[kind]);
    return {
      id: r.id,
      kind,
      name: p.name,
      category: p.category as PayorCategory | ProviderCategory,
      match: p.matchId ? { id: p.matchId, name: p.matchName ?? p.name } : now,
      transactionCount: p.count,
      details: p.details ?? null,
    };
  });
  const transactions: ImportTransaction[] = txRows.map((r) => {
    const p = r.payload as TxPayload;
    return {
      id: r.id,
      date: p.date,
      description: p.description,
      amount: dec(p.cents),
      direction: p.cents > 0 ? "in" : "out",
      entityId: p.entityKey ? (idByKey.get(p.entityKey) ?? null) : null,
      duplicate: r.duplicate || keys.has(p.dedupeKey),
      transfer: null,
      recorded: false,
      blocked: null,
    };
  });
  await offerTransfers(db, userId, transactions, rows, staged);
  const transferAccounts = await db
    .select({ id: account.id, name: account.name })
    .from(account)
    .where(and(eq(account.userId, userId), eq(account.currency, staged.currency), isNull(account.archivedAt)))
    .orderBy(account.name);
  return {
    ...base,
    account: {
      institution: staged.institution,
      last4: staged.last4,
      currency: staged.currency,
      kind: (["checking", "savings", "credit_card"].includes(staged.kind)
        ? staged.kind
        : "other") as AccountKind,
      match,
      suggestedName: staged.suggestedName,
    },
    accountOptions: [...(match ? [match] : []), ...options.filter((o) => o.id !== match?.id)],
    transactions,
    transferAccounts,
    entities,
  };
}

// The widest window the other half of these rows can fall in.
function transferRange(dates: IsoDate[]): { from: IsoDate; to: IsoDate } | null {
  const sorted = [...dates].sort();
  if (!sorted.length) return null;
  return {
    from: addDays(sorted[0]!, -PICKED_WINDOW_DAYS),
    to: addDays(sorted[sorted.length - 1]!, PICKED_WINDOW_DAYS),
  };
}

// PL-01 / D-144: read with the review, so a half saved since staging (another review confirmed first) counts.
async function offerTransfers(
  db: Database,
  userId: string,
  transactions: ImportTransaction[],
  rows: { id: string; payload: Record<string, unknown> }[],
  staged: StagedAccount,
): Promise<void> {
  const centsById = new Map(rows.map((r) => [r.id, (r.payload as TxPayload).cents]));
  const open = transactions
    .filter((t) => !t.duplicate)
    .map((t) => ({ id: t.id, date: t.date, cents: centsById.get(t.id) ?? 0 }));
  const range = transferRange(open.map((r) => r.date));
  if (!range) return;
  const recorded = staged.matchId
    ? pairUp(open, await transfersOn(db, staged.matchId, range.from, range.to), false)
    : new Map();
  const rest = open.filter((r) => !recorded.has(r.id));
  const halves = await transferHalves(db, userId, {
    currency: staged.currency,
    ...range,
    excludeAccountId: staged.matchId,
  });
  const matches = pairUp(
    rest,
    halves.filter((h) => h.joinable),
    true,
  );
  const blocked = pairUp(
    rest.filter((r) => !matches.has(r.id)),
    halves.filter((h) => !h.joinable),
    true,
    PICKED_WINDOW_DAYS,
  );
  for (const t of transactions) {
    if (recorded.has(t.id)) t.recorded = true;
    const b = blocked.get(t.id);
    if (b)
      t.blocked = { accountId: b.accountId, accountName: b.accountName, date: b.date, amount: dec(b.cents) };
    const m = matches.get(t.id);
    if (m)
      t.transfer = {
        kind: "match",
        transactionId: m.id,
        accountId: m.accountId,
        accountName: m.accountName,
        date: m.date,
        amount: dec(m.cents),
      };
    else if (!t.duplicate && !t.recorded && looksLikeTransfer(t.description))
      t.transfer = { kind: "suggest" };
  }
}

export async function discardImport(db: Database, userId: string, id: string): Promise<string | null> {
  const [row] = await db
    .delete(importJob)
    .where(and(eq(importJob.id, id), eq(importJob.userId, userId)))
    .returning({ blobPathname: importJob.blobPathname });
  return row?.blobPathname ?? null;
}

export type ConfirmChoices = {
  account: { kind: "existing"; id: string } | { kind: "new"; name: string };
  transactionIds: string[];
  // `domain` is the website as reviewed (null = none); left out, the suggested one is used.
  create: { id: string; name: string; category: string; domain?: string | null }[];
  // D-144: rows to record as transfers, by staged row id.
  transfers?: Record<string, TransferChoice>;
};

export type ConfirmResult =
  | { kind: "ok"; imported: number; skipped: number }
  | { kind: "not_found" }
  | { kind: "invalid"; message: string };

const asCategory = <T extends string>(list: readonly T[], value: string): T =>
  (list as readonly string[]).includes(value) ? (value as T) : ("other" as T);

// AC-19.2 / AC-19.3: creates the chosen account, payors and providers and the selected transactions in one
// DB transaction (Pending), then confirms them, which moves balances and runs the allocation rule (AC-18.5).
// Duplicates are checked again against the chosen account; the unique index catches the rest.
export async function confirmImport(
  db: Database,
  userId: string,
  id: string,
  choices: ConfirmChoices,
): Promise<ConfirmResult> {
  const job = await getImportJob(db, userId, id);
  if (!job || job.status !== "review") return { kind: "not_found" };
  const rows = await db.select().from(importRow).where(eq(importRow.importJobId, id));
  const staged = rows.find((r) => r.kind === "account")?.payload as StagedAccount | undefined;
  if (!staged) return { kind: "not_found" };

  let target: { id: string; currency: string } | null = null;
  if (choices.account.kind === "existing") {
    const [a] = await db
      .select({ id: account.id, currency: account.currency })
      .from(account)
      .where(and(eq(account.id, choices.account.id), eq(account.userId, userId), isNull(account.archivedAt)));
    if (!a || a.currency !== staged.currency)
      return { kind: "invalid", message: `Choose one of your ${staged.currency} accounts` };
    target = a;
  } else if (!choices.account.name.trim()) return { kind: "invalid", message: "Give the new account a name" };

  const wanted = new Set(choices.transactionIds);
  const selected = rows
    .filter((r) => r.kind === "transaction" && wanted.has(r.id) && !r.duplicate)
    .sort((a, b) => a.position - b.position)
    .map((r) => ({ ...(r.payload as TxPayload), rowId: r.id }));
  if (selected.length === 0) return { kind: "invalid", message: "Select at least one transaction" };

  // Rows already in the chosen account (an overlapping statement, or a second tab) are skipped.
  let keep = selected;
  if (target) {
    const dates = selected.map((r) => r.date).sort();
    const have = await existingKeysFor(db, target.id, dates[0]!, dates[dates.length - 1]!);
    const keys = withOccurrences(selected.map((r) => dedupeKey(r.date, r.cents, r.description)));
    keep = selected.filter((_, i) => !have.has(keys[i]!));
  }

  const transfers = await checkTransfers(db, userId, keep, choices.transfers ?? {}, {
    currency: staged.currency,
    targetId: target?.id ?? null,
  });

  const entityRows = new Map(
    rows.filter((r) => r.kind === "payor" || r.kind === "provider").map((r) => [r.id, r]),
  );
  const createById = new Map(choices.create.map((c) => [c.id, c]));

  const source = job.source;
  // A linked account starts where the bank is now, less what this import adds (confirming moves the balance).
  const openingCents =
    staged.currentCents !== null && staged.currentCents !== undefined
      ? staged.currentCents - keep.reduce((sum, r) => sum + r.cents, 0)
      : (staged.openingCents ?? 0);

  const inserted = await db.transaction(async (tx) => {
    const [locked] = await tx.select().from(importJob).where(eq(importJob.id, id)).for("update");
    if (!locked || locked.status !== "review") return null;

    let accountId = target?.id ?? "";
    if (!target) {
      const name = choices.account.kind === "new" ? choices.account.name.trim().slice(0, 100) : "";
      const [created] = await tx
        .insert(account)
        .values({
          userId,
          name,
          institution: staged.institution ?? name,
          type: staged.kind,
          currency: staged.currency,
          balance: (openingCents / 100).toFixed(2),
          country: staged.country ?? null,
          source,
          plaidAccountId: staged.plaidAccountId ?? null,
        })
        .returning({ id: account.id });
      accountId = created!.id;
    } else if (staged.plaidAccountId) {
      // An account the user picked for a linked one remembers it, so the next refresh matches it.
      await tx
        .update(account)
        .set({ plaidAccountId: staged.plaidAccountId })
        .where(and(eq(account.id, accountId), isNull(account.plaidAccountId)));
    }

    // Entity key → payor/provider id: matched ones (still the user's and not archived) or newly created. One
    // that another import created since this was staged is used, not created again (D-153).
    const known = await currentEntities(tx, userId);
    const linkByKey = new Map<string, { payorId: string | null; providerId: string | null }>();
    for (const row of entityRows.values()) {
      const p = row.payload as EntityPayload;
      const kind = row.kind as "payor" | "provider";
      let entityId: string | null = null;
      if (p.matchId) {
        const table = kind === "payor" ? payor : provider;
        const [m] = await tx
          .select({ id: table.id })
          .from(table)
          .where(and(eq(table.id, p.matchId), eq(table.userId, userId), isNull(table.archivedAt)));
        entityId = m?.id ?? null;
      } else {
        const choice = createById.get(row.id);
        const name = choice?.name.trim().slice(0, 100);
        const target = name ? normalizeMerchant(name) : "";
        const same = name
          ? known[kind].find((e) => target !== "" && normalizeMerchant(e.name) === target)
          : matchProvider(p.name, known[kind]);
        if (same) entityId = same.id;
        else if (choice && name) {
          // Renamed to someone else: the suggested country and city were for the old name.
          const kept = normalizeMerchant(name) === normalizeMerchant(p.name);
          const details = (kept && p.details) || NO_DETAILS;
          const detailsCheckedAt = kept && p.detailsChecked ? new Date() : null;
          const domain = choice.domain === undefined ? details.domain : choice.domain;
          if (kind === "payor") {
            const [c] = await tx
              .insert(payor)
              .values({
                userId,
                name,
                category: asCategory(payorCategories, choice.category),
                currency: staged.currency,
                country: details.country,
                domain,
                detailsCheckedAt,
              })
              .returning({ id: payor.id });
            entityId = c!.id;
          } else {
            const [c] = await tx
              .insert(provider)
              .values({
                userId,
                name,
                category: asCategory(providerCategories, choice.category),
                currency: staged.currency,
                country: details.country,
                address: placeAddress(details),
                domain,
                detailsCheckedAt,
              })
              .returning({ id: provider.id });
            entityId = c!.id;
          }
        }
      }
      linkByKey.set(p.key, {
        payorId: kind === "payor" ? entityId : null,
        providerId: kind === "provider" ? entityId : null,
      });
    }

    const keys = withOccurrences(keep.map((r) => dedupeKey(r.date, r.cents, r.description)));
    // D-154: a statement older than the one that opened the account. Its rows are already in the opening
    // balance, so what they move is taken back. A row on the start day itself is older too: the opening
    // statement would have had it.
    const start = target && source === "statement" ? await statementStart(tx, accountId) : null;
    const older = start !== null && keep.some((r) => r.date < start);
    const inOpening = (date: IsoDate) => older && date <= start;
    let alreadyIn = 0;
    // D-144: a row joined with its saved half isn't added; the join moves this account's balance.
    let joined = 0;
    const toInsert: { row: (typeof keep)[number]; key: string }[] = [];
    for (const [i, r] of keep.entries()) {
      const choice = transfers.get(r.rowId);
      if (
        choice?.kind === "match" &&
        (await joinAsTransfer(tx, userId, {
          transactionId: choice.transactionId,
          importAccountId: accountId,
          currency: staged.currency,
          cents: r.cents,
        }))
      ) {
        joined += 1;
        if (inOpening(r.date)) alreadyIn += r.cents;
      } else toInsert.push({ row: r, key: keys[i]! });
    }
    let asTransfer = 0;
    const values = toInsert.map(({ row: r, key }) => {
      const link = r.entityKey ? linkByKey.get(r.entityKey) : undefined;
      const amount = dec(r.cents);
      const choice = transfers.get(r.rowId);
      if (choice?.kind === "account") {
        asTransfer += 1;
        const sides = transferSides(accountId, choice.accountId, r.cents);
        return {
          userId,
          type: "transfer" as const,
          date: r.date,
          amount,
          currency: staged.currency,
          description: r.description,
          ...sides,
          payorId: null,
          providerId: null,
          source,
          plaidTransactionId: r.plaidId ?? null,
          status: "pending" as const,
          accountAmount: amount,
          toAccountAmount: amount,
          // The unique index is per account: keep the hash only when the transfer starts in this one.
          dedupeHash: sides.accountId === accountId ? hashKey(key) : null,
        };
      }
      return {
        userId,
        type: r.cents > 0 ? ("income" as const) : ("expense" as const),
        date: r.date,
        amount,
        currency: staged.currency,
        description: r.description,
        accountId,
        payorId: r.cents > 0 ? (link?.payorId ?? null) : null,
        providerId: r.cents < 0 ? (link?.providerId ?? null) : null,
        source,
        plaidTransactionId: r.plaidId ?? null,
        status: "pending" as const,
        accountAmount: amount,
        toAccountId: null,
        toAccountAmount: null,
        dedupeHash: hashKey(key),
      };
    });
    const ids: string[] = [];
    for (const chunk of chunked(values, 200)) {
      const out = await tx
        .insert(transaction)
        .values(chunk)
        // Either unique index: the same row in the account, or a Plaid transaction already imported.
        .onConflictDoNothing()
        .returning({
          id: transaction.id,
          date: transaction.date,
          type: transaction.type,
          accountId: transaction.accountId,
          amount: transaction.accountAmount,
        });
      ids.push(...out.map((o) => o.id));
      for (const o of out) {
        const into = o.type === "income" || (o.type === "transfer" && o.accountId !== accountId);
        if (inOpening(o.date)) alreadyIn += Math.round(Number(o.amount) * 100) * (into ? 1 : -1);
      }
    }
    await shiftBalance(tx, accountId, -alreadyIn);
    await tx.delete(importRow).where(eq(importRow.importJobId, id));
    await tx
      .update(importJob)
      .set({
        status: "done",
        counts: {
          ...locked.counts,
          imported: ids.length + joined,
          skipped: selected.length - ids.length - joined,
          transfers: joined + asTransfer,
        },
        updatedAt: new Date(),
      })
      .where(eq(importJob.id, id));
    return { ids, joined };
  });
  if (!inserted) return { kind: "not_found" };
  await confirmTransactions(db, userId, inserted.ids);
  const imported = inserted.ids.length + inserted.joined;
  return { kind: "ok", imported, skipped: selected.length - imported };
}

// D-144: the form's transfer choices, checked against the user's data. A match must still be a valid other
// half (opposite amount, within the window, used once); an account must be the user's, open, in the same
// currency and not the import's own. Anything else is imported as a plain row.
async function checkTransfers(
  db: Database,
  userId: string,
  rows: { rowId: string; date: IsoDate; cents: number }[],
  choices: Record<string, TransferChoice>,
  ctx: { currency: string; targetId: string | null },
): Promise<Map<string, TransferChoice>> {
  const out = new Map<string, TransferChoice>();
  const chosen = rows.filter((r) => choices[r.rowId]);
  const range = transferRange(chosen.map((r) => r.date));
  if (!range) return out;
  const halves = await transferHalves(db, userId, {
    currency: ctx.currency,
    ...range,
    excludeAccountId: ctx.targetId,
  });
  const candidates = new Map(halves.filter((h) => h.joinable).map((c) => [c.id, c]));
  const accounts = new Set(
    (
      await db
        .select({ id: account.id })
        .from(account)
        .where(
          and(eq(account.userId, userId), eq(account.currency, ctx.currency), isNull(account.archivedAt)),
        )
    )
      .map((a) => a.id)
      .filter((id) => id !== ctx.targetId),
  );
  const used = new Set<string>();
  for (const r of chosen) {
    const choice = choices[r.rowId]!;
    if (choice.kind === "account") {
      if (!accounts.has(choice.accountId)) continue;
      // The other half may already be saved in the picked account: join it, or, if it is counted in a
      // budget, import the row as usual. A new transfer would take the money out of that account twice.
      const half = pairUp(
        [{ id: r.rowId, date: r.date, cents: r.cents }],
        halves.filter((h) => h.accountId === choice.accountId && !used.has(h.id)),
        true,
        PICKED_WINDOW_DAYS,
      ).get(r.rowId);
      if (!half) out.set(r.rowId, choice);
      else if (half.joinable) {
        used.add(half.id);
        out.set(r.rowId, { kind: "match", transactionId: half.id });
      }
      continue;
    }
    const c = candidates.get(choice.transactionId);
    if (!c || used.has(c.id)) continue;
    const pair = pairUp([{ id: r.rowId, date: r.date, cents: r.cents }], [c], true);
    if (!pair.has(r.rowId)) continue;
    used.add(c.id);
    out.set(r.rowId, choice);
  }
  return out;
}

// Files whose import never got past extraction, for the orphan sweep (architecture § 4: older than 1 h).
export async function orphanImportFiles(
  db: Database,
  olderThan: Date,
): Promise<{ id: string; pathname: string }[]> {
  const rows = await db
    .select({ id: importJob.id, pathname: importJob.blobPathname })
    .from(importJob)
    .where(and(lte(importJob.updatedAt, olderThan), isNotNull(importJob.blobPathname)));
  return rows.filter((r): r is { id: string; pathname: string } => Boolean(r.pathname));
}
