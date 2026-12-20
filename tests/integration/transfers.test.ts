import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Database } from "@/lib/data/db";
import { account, importJob, provider, transaction } from "@/db/schema";
import { statementPrefix, type ImportReview } from "@/lib/domain/imports";
import type { TransferChoice } from "@/lib/domain/transfers";
import { createAuthUser, deleteAuthUser } from "./support";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: () => undefined }));

// PL-01 / D-144: transfers found while importing statements.
let db: Database;
const created: string[] = [];
const imports = await import("@/lib/data/imports");
const { runImport } = await import("@/lib/imports/runImport");
const blob = await import("@/lib/integrations/blob");
const budgets = await import("@/lib/data/budgets");
const TODAY = "2026-12-17";

beforeAll(async () => {
  const { createDb } = await import("@/lib/data/db");
  db = createDb(process.env.DATABASE_URL_TEST ?? "");
});

afterAll(async () => {
  for (const id of created) await deleteAuthUser(db, id);
});

async function user(): Promise<string> {
  const id = await createAuthUser(db, true);
  created.push(id);
  return id;
}

type Line = { date: string; amount: string; description: string; counterparty?: string };

// A fake PDF statement (the test extractor reads the JSON), uploaded and read into a review.
async function review(
  owner: string,
  bank: { institution: string; last4: string; kind: string; opening: string },
  lines: Line[],
): Promise<ImportReview> {
  const body = new TextEncoder().encode(
    `%PDF-1.4\n% test\nSTATEMENT:${JSON.stringify({
      account: { institution: bank.institution, last4: bank.last4, currency: "USD", kind: bank.kind },
      openingBalance: bank.opening,
      closingBalance: null,
      transactions: lines.map((l) => ({ category: null, counterparty: null, ...l })),
    })}\n%%EOF`,
  );
  const pathname = `${statementPrefix(blob.blobEnv(), owner)}${crypto.randomUUID()}.pdf`;
  await blob.putPrivate(pathname, new Blob([Buffer.from(body)]), "application/octet-stream");
  const job = await imports.createImportJob(db, owner, {
    fileName: `${bank.last4}.pdf`,
    blobPathname: pathname,
  });
  if (job === "rate_limited") throw new Error("rate limited");
  await runImport(db, owner, job.id, TODAY);
  return (await imports.getImportReview(db, owner, job.id))!;
}

// Confirms every selectable row into the matched account, or a new one named with the last 4 digits.
async function confirm(
  owner: string,
  r: ImportReview,
  name: string,
  pick: (tx: ImportReview["transactions"][number]) => TransferChoice | undefined = () => undefined,
) {
  const rows = r.transactions.filter((t) => !t.duplicate && !t.recorded);
  const transfers: Record<string, TransferChoice> = {};
  for (const t of rows) {
    const choice = pick(t);
    if (choice) transfers[t.id] = choice;
  }
  return imports.confirmImport(db, owner, r.id, {
    account: r.account?.match ? { kind: "existing", id: r.account.match.id } : { kind: "new", name },
    transactionIds: rows.map((t) => t.id),
    create: r.entities.filter((e) => !e.match).map((e) => ({ id: e.id, name: e.name, category: "other" })),
    transfers,
  });
}

const matchOf = (t: ImportReview["transactions"][number]): TransferChoice | undefined =>
  t.transfer?.kind === "match" ? { kind: "match", transactionId: t.transfer.transactionId } : undefined;

async function accountNamed(owner: string, name: string) {
  const rows = await db.select().from(account).where(eq(account.userId, owner));
  const found = rows.find((a) => a.name === name);
  if (!found) throw new Error(`no account ${name}`);
  return { id: found.id, balance: Number(found.balance) };
}

const txsOf = (owner: string) => db.select().from(transaction).where(eq(transaction.userId, owner));

const CHECKING = { institution: "Harbor Bank", last4: "1111", kind: "checking", opening: "1000.00" };
const CARD = { institution: "Harbor Bank", last4: "2222", kind: "credit_card", opening: "-300.00" };
const CHECKING_LINES: Line[] = [
  { date: "2026-12-03", amount: "-500.00", description: "ONLINE PAYMENT TO CARD 2222" },
  { date: "2026-12-04", amount: "-20.00", description: "CAFE", counterparty: "Cafe" },
];
const CARD_LINES: Line[] = [
  { date: "2026-12-06", amount: "500.00", description: "PAYMENT THANK YOU" },
  { date: "2026-12-05", amount: "-40.00", description: "GROCER 12", counterparty: "Grocer" },
];

describe("Transfers on import (PL-01, D-144)", () => {
  it("AC-19.12 checking first: the card's payment joins the saved expense into one transfer", async () => {
    const owner = await user();
    const first = await review(owner, CHECKING, CHECKING_LINES);
    expect(await confirm(owner, first, "Harbor ····1111")).toMatchObject({ kind: "ok", imported: 2 });
    const checking = await accountNamed(owner, "Harbor ····1111");
    expect(checking.balance).toBeCloseTo(480);
    const saved = (await txsOf(owner)).find((t) => t.description.startsWith("ONLINE PAYMENT"))!;

    const card = await review(owner, CARD, CARD_LINES);
    const payment = card.transactions.find((t) => t.description === "PAYMENT THANK YOU")!;
    expect(payment.transfer).toMatchObject({
      kind: "match",
      transactionId: saved.id,
      accountName: "Harbor ····1111",
      amount: "500.00",
    });
    expect(card.transactions.find((t) => t.description === "GROCER 12")!.transfer).toBeNull();

    const result = await confirm(owner, card, "Harbor ····2222", matchOf);
    expect(result).toEqual({ kind: "ok", imported: 2, skipped: 0 });
    const [job] = await db.select().from(importJob).where(eq(importJob.id, card.id));
    expect(job!.counts.transfers).toBe(1);

    const cardAccount = await accountNamed(owner, "Harbor ····2222");
    // Opening −300, the payment +500, groceries −40; checking didn't move again.
    expect(cardAccount.balance).toBeCloseTo(160);
    expect((await accountNamed(owner, "Harbor ····1111")).balance).toBeCloseTo(480);
    const all = await txsOf(owner);
    expect(all).toHaveLength(3);
    expect(all.find((t) => t.id === saved.id)).toMatchObject({
      type: "transfer",
      accountId: checking.id,
      toAccountId: cardAccount.id,
      payorId: null,
      providerId: null,
      status: "confirmed",
    });

    // AC-19.14: either statement imported again adds nothing new.
    const cardAgain = await review(owner, CARD, CARD_LINES);
    expect(cardAgain.account?.match?.id).toBe(cardAccount.id);
    expect(cardAgain.transactions.every((t) => t.duplicate || t.recorded)).toBe(true);
    expect(cardAgain.transactions.find((t) => t.description === "PAYMENT THANK YOU")).toMatchObject({
      recorded: true,
      transfer: null,
    });
    const checkingAgain = await review(owner, CHECKING, CHECKING_LINES);
    expect(checkingAgain.transactions.every((t) => t.duplicate || t.recorded)).toBe(true);
  });

  it("AC-19.13 card first: a payment that reads like a transfer becomes one with the account picked", async () => {
    const owner = await user();
    const bank = { ...CHECKING, institution: "Bay Bank", last4: "3333" };
    const opened = await review(owner, bank, [
      { date: "2026-12-01", amount: "-10.00", description: "CAFE", counterparty: "Cafe" },
    ]);
    await confirm(owner, opened, "Bay ····3333");
    const checking = await accountNamed(owner, "Bay ····3333");

    const card = await review(
      owner,
      { ...CARD, institution: "Bay Bank", last4: "4444", opening: "-400.00" },
      [{ date: "2026-12-08", amount: "250.00", description: "PAYMENT THANK YOU" }],
    );
    const payment = card.transactions[0]!;
    expect(payment.transfer).toEqual({ kind: "suggest" });
    expect(card.transferAccounts.map((a) => a.id)).toContain(checking.id);

    await confirm(owner, card, "Bay ····4444", () => ({ kind: "account", accountId: checking.id }));
    const cardAccount = await accountNamed(owner, "Bay ····4444");
    expect(cardAccount.balance).toBeCloseTo(-150);
    expect((await accountNamed(owner, "Bay ····3333")).balance).toBeCloseTo(740);
    const transfer = (await txsOf(owner)).find((t) => t.type === "transfer")!;
    expect(transfer).toMatchObject({
      accountId: checking.id,
      toAccountId: cardAccount.id,
      status: "confirmed",
      dedupeHash: null,
    });

    // The checking statement shows the same payment under its own wording and date: already recorded.
    const later = await review(owner, bank, [
      { date: "2026-12-01", amount: "-10.00", description: "CAFE", counterparty: "Cafe" },
      { date: "2026-12-06", amount: "-250.00", description: "ONLINE PAYMENT TO CARD 4444" },
    ]);
    expect(later.account?.match?.id).toBe(checking.id);
    expect(later.transactions.find((t) => t.description.startsWith("ONLINE PAYMENT"))).toMatchObject({
      recorded: true,
      transfer: null,
      duplicate: false,
    });
  });

  it("AC-19.12 two reviews claiming one saved expense: the second imports its row as usual", async () => {
    const owner = await user();
    const first = await review(owner, { ...CHECKING, last4: "5555" }, [CHECKING_LINES[0]!]);
    await confirm(owner, first, "Harbor ····5555");
    const cardLines = [{ ...CARD_LINES[0]! }];
    const a = await review(owner, { ...CARD, last4: "6666" }, cardLines);
    const b = await review(owner, { ...CARD, last4: "7777" }, cardLines);
    expect(a.transactions[0]!.transfer?.kind).toBe("match");
    expect(b.transactions[0]!.transfer?.kind).toBe("match");

    await confirm(owner, a, "Harbor ····6666", matchOf);
    expect(await confirm(owner, b, "Harbor ····7777", matchOf)).toMatchObject({ kind: "ok", imported: 1 });
    const all = await txsOf(owner);
    expect(all.filter((t) => t.type === "transfer")).toHaveLength(1);
    expect(all.filter((t) => t.type === "income")).toHaveLength(1);
    expect((await accountNamed(owner, "Harbor ····7777")).balance).toBeCloseTo(200);
  });

  it("AC-19.12 a saved half counted in a budget isn't joined, offered, or debited twice", async () => {
    const owner = await user();
    const [cardCo] = await db
      .insert(provider)
      .values({ userId: owner, name: "Card Co", category: "other", currency: "USD" })
      .returning({ id: provider.id });
    const budget = await budgets.createBudget(
      db,
      owner,
      {
        name: "Plan",
        startDate: "2026-12-01",
        endDate: "2027-11-30",
        baseCurrency: "USD",
        savingsTarget: "100",
        minIncome: null,
        maxExpense: null,
      },
      [
        {
          kind: "expense",
          category: "Debt",
          name: "Card payment",
          payorId: null,
          providerId: cardCo!.id,
          amount: "500.00",
          schedule: { frequency: "monthly", expectedDate: null, weekday: null, dayOfMonth: 3, month: null },
        },
      ],
    );
    expect(budget.kind).toBe("saved");
    const first = await review(owner, { ...CHECKING, last4: "1212" }, [
      { ...CHECKING_LINES[0]!, counterparty: "Card Co" },
    ]);
    await confirm(owner, first, "Harbor ····1212");
    const checking = await accountNamed(owner, "Harbor ····1212");
    const [saved] = await txsOf(owner);
    expect(saved!.status).toBe("allocated");

    const card = await review(owner, { ...CARD, last4: "3434" }, [CARD_LINES[0]!]);
    expect(card.transactions[0]).toMatchObject({
      transfer: { kind: "suggest" },
      blocked: { accountId: checking.id, accountName: "Harbor ····1212", amount: "500.00" },
    });
    // Even sent by hand, the picked account isn't debited a second time: the row is imported as usual.
    await confirm(owner, card, "Harbor ····3434", () => ({ kind: "account", accountId: checking.id }));
    expect((await accountNamed(owner, "Harbor ····1212")).balance).toBeCloseTo(500);
    expect((await accountNamed(owner, "Harbor ····3434")).balance).toBeCloseTo(200);
    const all = await txsOf(owner);
    expect(all.map((t) => t.type).sort()).toEqual(["expense", "income"]);
  });

  it("AC-19.13 a picked account whose half is saved a week away joins it instead of adding a transfer", async () => {
    const owner = await user();
    const first = await review(owner, { ...CHECKING, last4: "5656" }, [
      { date: "2026-12-01", amount: "-500.00", description: "ONLINE PAYMENT TO CARD" },
    ]);
    await confirm(owner, first, "Harbor ····5656");
    const checking = await accountNamed(owner, "Harbor ····5656");
    const card = await review(owner, { ...CARD, last4: "7878" }, [
      { date: "2026-12-08", amount: "500.00", description: "PAYMENT THANK YOU" },
    ]);
    // Seven days apart: no automatic match, only the suggestion.
    expect(card.transactions[0]!.transfer).toEqual({ kind: "suggest" });
    await confirm(owner, card, "Harbor ····7878", () => ({ kind: "account", accountId: checking.id }));
    const all = await txsOf(owner);
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ type: "transfer", accountId: checking.id });
    expect((await accountNamed(owner, "Harbor ····5656")).balance).toBeCloseTo(500);
    expect((await accountNamed(owner, "Harbor ····7878")).balance).toBeCloseTo(200);
  });

  it("D-144 an account that isn't the user's, or the import's own, is ignored", async () => {
    const owner = await user();
    const stranger = await user();
    const theirs = await review(stranger, { ...CHECKING, last4: "8888" }, [CHECKING_LINES[1]!]);
    await confirm(stranger, theirs, "Theirs ····8888");
    const foreign = await accountNamed(stranger, "Theirs ····8888");

    const card = await review(owner, { ...CARD, last4: "9999" }, [CARD_LINES[0]!]);
    await confirm(owner, card, "Mine ····9999", () => ({ kind: "account", accountId: foreign.id }));
    const [row] = await txsOf(owner);
    expect(row).toMatchObject({ type: "income", toAccountId: null });
    expect((await accountNamed(stranger, "Theirs ····8888")).balance).toBeCloseTo(980);
  });
});
