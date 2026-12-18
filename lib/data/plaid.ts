import "server-only";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import {
  account,
  importJob,
  payor,
  plaidConnection,
  provider,
  transaction,
  type LinkedAccount,
  type PlaidConnection,
} from "@/db/schema";
import { captureServerEvent } from "@/lib/analytics/server";
import { open, seal } from "@/lib/crypto/secretBox";
import type { Database } from "@/lib/data/db";
import { existingKeysFor, writeStaging, type Staging } from "@/lib/data/imports";
import type { IsoDate } from "@/lib/domain/dates";
import type { BankConnectionView } from "@/lib/domain/offers";
import {
  accountKind,
  accountLabel,
  balanceCents,
  isBudgetAccount,
  MAX_BANKS,
  plaidRows,
  starKind,
  type PlaidAccountInfo,
  type PlaidTxInfo,
} from "@/lib/domain/plaid";
import { matchAccount, stage } from "@/lib/domain/statements";
import { PlaidCallError, type PlaidPort, type SyncPage } from "@/lib/integrations/plaid";

// F-20 data layer: a linked Plaid item, its syncs staged as one review per bank account (D-102, AC-20.2),
// refresh (AC-20.3) and revocation (AC-20.4).

export type SyncResult =
  | { kind: "ok"; reviews: number; transactions: number }
  | { kind: "not_ready" }
  | { kind: "busy" }
  | { kind: "none" }
  | { kind: "error"; code: string };

export type ConnectResult =
  | { kind: "ok"; view: BankConnectionView; sync: SyncResult }
  | { kind: "limit" }
  | { kind: "duplicate"; institution: string }
  | { kind: "error"; code: string };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const isoDay = (d: Date) => d.toISOString().slice(0, 10) as IsoDate;

export async function listConnections(db: Database, userId: string) {
  return db
    .select()
    .from(plaidConnection)
    .where(eq(plaidConnection.userId, userId))
    .orderBy(asc(plaidConnection.createdAt));
}

async function getConnection(db: Database, userId: string, id: string) {
  const [row] = await db
    .select()
    .from(plaidConnection)
    .where(and(eq(plaidConnection.id, id), eq(plaidConnection.userId, userId)));
  return row ?? null;
}

function viewOf(row: PlaidConnection): BankConnectionView {
  return {
    id: row.id,
    institution: row.institution,
    accounts: row.accounts.map(({ name, mask, kind }) => ({ name, mask, kind })),
    lastSyncedAt: row.lastSyncAt,
  };
}

// D-126: every connected bank, oldest first.
export async function bankConnectionViews(db: Database, userId: string): Promise<BankConnectionView[]> {
  return (await listConnections(db, userId)).map(viewOf);
}

// Every page from `cursor`; a page that fails mid-way restarts the loop from the first cursor (Plaid's rule).
// Right after linking, Plaid can still be pulling the history: wait up to `waitMs` for it.
async function pull(
  port: PlaidPort,
  accessToken: string,
  cursor: string | null,
  waitMs: number,
): Promise<{ added: PlaidTxInfo[]; cursor: string } | "not_ready"> {
  const deadline = Date.now() + waitMs;
  for (let attempt = 0; ; attempt++) {
    try {
      const added: PlaidTxInfo[] = [];
      let at = cursor;
      let page: SyncPage;
      do {
        page = await port.sync(accessToken, at);
        added.push(...page.added);
        at = page.nextCursor;
      } while (page.hasMore);
      // Not ready yet (or only the first 30 days): wait while there's time, as long as nothing was synced before.
      const waiting = page.status === "not_ready" || (page.status === "initial" && cursor === null);
      if (waiting && Date.now() < deadline) {
        await sleep(2000);
        continue;
      }
      if (page.status === "not_ready" || !at) return "not_ready";
      return { added, cursor: at };
    } catch (error) {
      if (
        error instanceof PlaidCallError &&
        error.code === "TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION" &&
        attempt < 3
      )
        continue;
      throw error;
    }
  }
}

// Pulls what's new and stages one review per bank account with new rows. The cursor moves in the same
// transaction as the staging, on the connection row locked, so a double click can't stage twice.
export async function syncConnection(
  db: Database,
  port: PlaidPort,
  userId: string,
  connectionId: string,
  opts: { now?: Date; waitMs?: number } = {},
): Promise<SyncResult> {
  const now = opts.now ?? new Date();
  const conn = await getConnection(db, userId, connectionId);
  if (!conn) return { kind: "none" };
  const accessToken = open(conn.accessTokenEnc);
  let pulled: Awaited<ReturnType<typeof pull>>;
  let item: { institution: string; accounts: PlaidAccountInfo[] };
  try {
    pulled = await pull(port, accessToken, conn.cursor, opts.waitMs ?? 0);
    if (pulled === "not_ready") return { kind: "not_ready" };
    item = await port.item(accessToken);
    item = { ...item, accounts: item.accounts.filter(isBudgetAccount) };
  } catch (error) {
    const code = error instanceof PlaidCallError ? error.code : "UNKNOWN";
    console.error("[plaid/sync]", code);
    return { kind: "error", code };
  }
  const added = pulled.added;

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
  const ids = added.map((t) => t.transactionId);
  const imported = new Set(
    ids.length
      ? (
          await db
            .select({ id: transaction.plaidTransactionId })
            .from(transaction)
            .where(and(eq(transaction.userId, userId), inArray(transaction.plaidTransactionId, ids)))
        ).map((r) => r.id)
      : [],
  );

  const today = isoDay(now);
  const reviews: { fileName: string; staging: Staging }[] = [];
  for (const acct of item.accounts) {
    const rows = plaidRows(added, acct.accountId);
    if (rows.length === 0) continue;
    const currency = acct.currency ?? "USD";
    const match =
      accounts.find((a) => a.plaidAccountId === acct.accountId) ??
      matchAccount({ institution: item.institution, last4: acct.mask, currency }, accounts);
    const keys = match
      ? await existingKeysFor(db, match.id, rows[0]!.date, rows[rows.length - 1]!.date)
      : new Set<string>();
    const result = stage({ rows }, { uploadDate: today, payors, providers, existingKeys: keys });
    for (const r of result.rows) if (r.plaidId && imported.has(r.plaidId)) r.duplicate = true;
    if (result.rows.length === 0) continue;
    reviews.push({
      fileName: accountLabel(item.institution, acct),
      staging: {
        account: {
          institution: item.institution,
          last4: acct.mask,
          currency,
          kind: accountKind(acct.type, acct.subtype),
          suggestedName: accountLabel(item.institution, acct),
          matchId: match?.id ?? null,
          openingCents: null,
          plaidAccountId: acct.accountId,
          currentCents: balanceCents(acct),
        },
        result,
        counts: {
          transactions: result.rows.length,
          duplicates: result.rows.filter((r) => r.duplicate).length,
          tooOld: result.tooOld,
          unreadable: 0,
          partial: false,
        },
      },
    });
  }

  const linked: LinkedAccount[] = item.accounts.map((a) => ({
    plaidAccountId: a.accountId,
    name: a.name,
    mask: a.mask,
    kind: starKind(a.type, a.subtype),
  }));
  const staged = await db.transaction(async (tx) => {
    const [locked] = await tx
      .select({ cursor: plaidConnection.cursor })
      .from(plaidConnection)
      .where(eq(plaidConnection.id, conn.id))
      .for("update");
    if (!locked || locked.cursor !== conn.cursor) return null;
    for (const review of reviews) {
      const [job] = await tx
        .insert(importJob)
        .values({ userId, source: "plaid", fileName: review.fileName, status: "extracting" })
        .returning({ id: importJob.id });
      await writeStaging(tx, job!.id, review.staging);
    }
    await tx
      .update(plaidConnection)
      .set({ cursor: pulled.cursor, lastSyncAt: now, accounts: linked, institution: item.institution })
      .where(eq(plaidConnection.id, conn.id));
    return reviews.length;
  });
  if (staged === null) return { kind: "busy" };
  return {
    kind: "ok",
    reviews: staged,
    transactions: reviews.reduce((n, r) => n + r.staging.result.rows.filter((x) => !x.duplicate).length, 0),
  };
}

// AC-20.1: exchange Link's public token, keep the item (token sealed), then the first sync. Up to MAX_BANKS
// banks; the same bank twice is refused and the new item revoked, so its accounts can't arrive twice (D-126).
export async function connectBank(
  db: Database,
  port: PlaidPort,
  userId: string,
  publicToken: string,
  opts: { now?: Date; waitMs?: number } = {},
): Promise<ConnectResult> {
  const existing = await listConnections(db, userId);
  if (existing.length >= MAX_BANKS) return { kind: "limit" };
  let exchanged: { accessToken: string; itemId: string };
  let item: { institution: string; accounts: PlaidAccountInfo[] };
  try {
    exchanged = await port.exchange(publicToken);
    item = await port.item(exchanged.accessToken);
    item = { ...item, accounts: item.accounts.filter(isBudgetAccount) };
  } catch (error) {
    const code = error instanceof PlaidCallError ? error.code : "UNKNOWN";
    console.error("[plaid/connect]", code);
    return { kind: "error", code };
  }
  const same = (a: string) => a.trim().toLowerCase() === item.institution.trim().toLowerCase();
  if (existing.some((c) => same(c.institution))) {
    await port.remove(exchanged.accessToken).catch(() => undefined);
    return { kind: "duplicate", institution: item.institution };
  }
  const [row] = await db
    .insert(plaidConnection)
    .values({
      userId,
      itemId: exchanged.itemId,
      accessTokenEnc: seal(exchanged.accessToken),
      institution: item.institution,
      accounts: item.accounts.map((a) => ({
        plaidAccountId: a.accountId,
        name: a.name,
        mask: a.mask,
        kind: starKind(a.type, a.subtype),
      })),
    })
    .returning({ id: plaidConnection.id });
  captureServerEvent(userId, "bank_connected", {});
  const sync = await syncConnection(db, port, userId, row!.id, opts);
  const view = await getConnection(db, userId, row!.id);
  return { kind: "ok", view: viewOf(view!), sync };
}

// AC-20.4: revoke the item at Plaid, then forget it. Imported accounts and transactions stay.
export async function disconnectBank(
  db: Database,
  port: PlaidPort,
  userId: string,
  connectionId: string,
): Promise<"ok" | "none" | { error: string }> {
  const conn = await getConnection(db, userId, connectionId);
  if (!conn) return "none";
  try {
    await port.remove(open(conn.accessTokenEnc));
  } catch (error) {
    const code = error instanceof PlaidCallError ? error.code : "UNKNOWN";
    // Already gone at Plaid: nothing left to revoke.
    if (code !== "ITEM_NOT_FOUND" && code !== "INVALID_ACCESS_TOKEN") {
      console.error("[plaid/disconnect]", code);
      return { error: code };
    }
  }
  await db.delete(plaidConnection).where(eq(plaidConnection.id, conn.id));
  return "ok";
}

// AC-20.4 on account deletion: revoke every item first. A Plaid outage is logged and doesn't block the deletion.
export async function revokeBankItems(db: Database, port: PlaidPort, userId: string): Promise<void> {
  const rows = await db.select().from(plaidConnection).where(eq(plaidConnection.userId, userId));
  for (const row of rows) {
    try {
      await port.remove(open(row.accessTokenEnc));
    } catch (error) {
      console.error("[plaid/revoke]", error instanceof PlaidCallError ? error.code : "UNKNOWN");
    }
  }
}
