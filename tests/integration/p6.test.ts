import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Database } from "@/lib/data/db";
import {
  account,
  budgetItem,
  bucket,
  category,
  importJob,
  importRow,
  payor,
  provider,
  transaction,
} from "@/db/schema";
import type { BudgetInput } from "@/lib/domain/budgetForms";
import { statementPrefix } from "@/lib/domain/imports";
import { createAuthUser, deleteAuthUser } from "./support";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: () => undefined }));

let db: Database;
const created: string[] = [];
const imports = await import("@/lib/data/imports");
const { runImport } = await import("@/lib/imports/runImport");
const { sweepImportOrphans } = await import("@/lib/imports/sweep");
const { assistedDraft } = await import("@/lib/data/assisted");
const budgets = await import("@/lib/data/budgets");
const blob = await import("@/lib/integrations/blob");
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

const CSV = [
  "Date,Description,Amount",
  "12/01/2026,ACME PAYROLL,3000.00",
  "12/02/2026,CORNER MARKET 123,-45.10",
  "12/02/2026,CORNER MARKET 123,-45.10",
  "12/05/2026,CITY POWER,-80.00",
  "11/05/2025,OLD THING,-5.00",
  "garbage,BROKEN,-1.00",
].join("\n");

// Uploads a file to the user's (fake) private folder and starts an import for it.
async function upload(owner: string, fileName: string, body: string | Uint8Array): Promise<string> {
  const kind = fileName.split(".").pop()!;
  const pathname = `${statementPrefix(blob.blobEnv(), owner)}${crypto.randomUUID()}.${kind}`;
  await blob.putPrivate(
    pathname,
    new Blob([typeof body === "string" ? body : Buffer.from(body)]),
    "application/octet-stream",
  );
  const job = await imports.createImportJob(db, owner, { fileName, blobPathname: pathname });
  if (job === "rate_limited") throw new Error("rate limited");
  return job.id;
}

function pdfWith(statement: object): Uint8Array {
  return new TextEncoder().encode(`%PDF-1.4\n% test\nSTATEMENT:${JSON.stringify(statement)}\n%%EOF`);
}

describe("P6 statement import", () => {
  it("AC-19.1 AC-19.4 AC-19.5 AC-19.7 a CSV is read into a review, and the file is deleted", async () => {
    const owner = await user();
    const id = await upload(owner, "export.csv", CSV);
    const [before] = await db.select().from(importJob).where(eq(importJob.id, id));
    await runImport(db, owner, id, TODAY);

    expect(await blob.readPrivate(before!.blobPathname!)).toBeNull();
    const review = await imports.getImportReview(db, owner, id);
    expect(review?.status).toBe("review");
    expect(review?.transactions).toHaveLength(4);
    expect(review?.tooOld).toBe(1);
    expect(review?.partial).toBe(true);
    expect(review?.account).toMatchObject({ match: null, currency: "USD" });
    const names = review!.entities.map((e) => `${e.kind}:${e.name}`).sort();
    expect(names).toEqual(["payor:Acme Payroll", "provider:City Power", "provider:Corner Market"]);
    const [job] = await db.select().from(importJob).where(eq(importJob.id, id));
    expect(job!.blobPathname).toBeNull();
    expect(await imports.listUnfinishedImports(db, owner)).toHaveLength(1);
  });

  it("AC-19.2 confirming creates the account, payors, providers and confirmed transactions", async () => {
    const owner = await user();
    const id = await upload(owner, "export.csv", CSV);
    await runImport(db, owner, id, TODAY);
    const review = (await imports.getImportReview(db, owner, id))!;
    const result = await imports.confirmImport(db, owner, id, {
      account: { kind: "new", name: "Imported checking" },
      transactionIds: review.transactions.map((t) => t.id),
      create: review.entities.map((e) => ({
        id: e.id,
        name: e.name,
        category: e.kind === "payor" ? "employer" : "utilities",
      })),
    });
    expect(result).toEqual({ kind: "ok", imported: 4, skipped: 0 });

    const [acct] = await db.select().from(account).where(eq(account.userId, owner));
    expect(acct).toMatchObject({ name: "Imported checking", source: "statement", currency: "USD" });
    // Opening balance unknown for a CSV (0), plus the four rows.
    expect(Number(acct!.balance)).toBeCloseTo(3000 - 45.1 - 45.1 - 80);
    const rows = await db.select().from(transaction).where(eq(transaction.userId, owner));
    expect(rows.every((r) => r.source === "statement" && r.status !== "pending")).toBe(true);
    expect(rows.filter((r) => r.payorId)).toHaveLength(1);
    expect(rows.filter((r) => r.providerId)).toHaveLength(3);
    expect(await db.select().from(payor).where(eq(payor.userId, owner))).toHaveLength(1);
    expect(await db.select().from(provider).where(eq(provider.userId, owner))).toHaveLength(2);
    expect(await db.select().from(importRow).where(eq(importRow.importJobId, id))).toHaveLength(0);
    expect((await imports.getImportReview(db, owner, id))?.status).toBe("done");

    // AC-19.3: the same CSV again (no bank details on it) matches the account by its rows.
    const again2 = await upload(owner, "export.csv", CSV);
    await runImport(db, owner, again2, TODAY);
    const second = (await imports.getImportReview(db, owner, again2))!;
    expect(second.account?.match?.id).toBe(acct!.id);
    expect(second.transactions.every((t) => t.duplicate)).toBe(true);

    // Confirming twice does nothing.
    const again = await imports.confirmImport(db, owner, id, {
      account: { kind: "new", name: "x" },
      transactionIds: review.transactions.map((t) => t.id),
      create: [],
    });
    expect(again.kind).toBe("not_found");
  });

  it("AC-19.3 importing the same statement again flags every row a duplicate and creates nothing", async () => {
    const owner = await user();
    const first = await upload(
      owner,
      "card.pdf",
      pdfWith({
        account: { institution: "Northwind Bank", last4: "4821", currency: "EUR", kind: "credit_card" },
        openingBalance: "-100.00",
        closingBalance: null,
        transactions: [
          {
            date: "2026-12-01",
            amount: "-4.50",
            description: "CAFE",
            counterparty: "Cafe",
            category: "entertainment",
          },
          {
            date: "2026-12-01",
            amount: "-4.50",
            description: "CAFE",
            counterparty: "Cafe",
            category: "entertainment",
          },
        ],
      }),
    );
    await runImport(db, owner, first, TODAY);
    let review = (await imports.getImportReview(db, owner, first))!;
    expect(review.account).toMatchObject({
      institution: "Northwind Bank",
      last4: "4821",
      kind: "credit_card",
      currency: "EUR",
    });
    await imports.confirmImport(db, owner, first, {
      account: { kind: "new", name: review.account!.suggestedName },
      transactionIds: review.transactions.map((t) => t.id),
      create: [],
    });
    const [acct] = await db.select().from(account).where(eq(account.userId, owner));
    expect(Number(acct!.balance)).toBeCloseTo(-109);

    const second = await upload(
      owner,
      "card.pdf",
      pdfWith({
        account: { institution: "Northwind Bank", last4: "4821", currency: "EUR", kind: "credit_card" },
        openingBalance: null,
        closingBalance: null,
        transactions: [
          { date: "2026-12-01", amount: "-4.50", description: "CAFE", counterparty: "Cafe", category: null },
          { date: "2026-12-01", amount: "-4.50", description: "CAFE", counterparty: "Cafe", category: null },
          { date: "2026-12-02", amount: "-9.00", description: "CAFE", counterparty: "Cafe", category: null },
        ],
      }),
    );
    await runImport(db, owner, second, TODAY);
    review = (await imports.getImportReview(db, owner, second))!;
    expect(review.account?.match?.id).toBe(acct!.id);
    expect(review.transactions.map((t) => t.duplicate)).toEqual([true, true, false]);
    // Even if duplicates are sent, they are not created.
    const result = await imports.confirmImport(db, owner, second, {
      account: { kind: "existing", id: acct!.id },
      transactionIds: review.transactions.map((t) => t.id),
      create: [],
    });
    expect(result).toEqual({ kind: "ok", imported: 1, skipped: 0 });
    expect(await db.select().from(transaction).where(eq(transaction.userId, owner))).toHaveLength(3);
  });

  // Two statements of one account, read before either is confirmed; they overlap on 12-02.
  async function stagedPair(owner: string): Promise<[string, string]> {
    const row = (date: string, amount: string, name: string) => ({
      date,
      amount,
      description: name.toUpperCase(),
      counterparty: name,
      category: null,
    });
    const statement = (openingBalance: string | null, transactions: object[]) =>
      pdfWith({
        account: { institution: "Northwind Bank", last4: "4821", currency: "USD", kind: "checking" },
        openingBalance,
        closingBalance: null,
        transactions,
      });
    const a = await upload(
      owner,
      "a.pdf",
      statement("100.00", [
        row("2026-12-01", "500.00", "Acme Payroll"),
        row("2026-12-02", "-20.00", "City Power"),
      ]),
    );
    const b = await upload(
      owner,
      "b.pdf",
      statement("580.00", [
        row("2026-12-02", "-20.00", "City Power"),
        row("2026-12-09", "-30.00", "City Power"),
        row("2026-12-10", "500.00", "Acme Payroll"),
      ]),
    );
    await Promise.all([runImport(db, owner, a, TODAY), runImport(db, owner, b, TODAY)]);
    return [a, b];
  }
  // What the review form sends when nothing is changed.
  const defaults = (review: NonNullable<Awaited<ReturnType<typeof imports.getImportReview>>>) => ({
    account: review.account!.match
      ? { kind: "existing" as const, id: review.account!.match.id }
      : { kind: "new" as const, name: review.account!.suggestedName },
    transactionIds: review.transactions.filter((t) => !t.duplicate).map((t) => t.id),
    create: review.entities
      .filter((e) => !e.match)
      .map((e) => ({ id: e.id, name: e.name, category: "other" })),
  });

  it("AC-19.15 statements read together share the account, payors and providers of the one confirmed first", async () => {
    const owner = await user();
    const [a, b] = await stagedPair(owner);
    const stale = (await imports.getImportReview(db, owner, b))!;
    expect(stale.account?.match).toBeNull();
    await imports.confirmImport(db, owner, a, defaults((await imports.getImportReview(db, owner, a))!));

    const review = (await imports.getImportReview(db, owner, b))!;
    const [acct] = await db.select().from(account).where(eq(account.userId, owner));
    expect(review.account?.match?.id).toBe(acct!.id);
    expect(review.transactions.map((t) => t.duplicate)).toEqual([true, false, false]);
    expect(review.entities.every((e) => e.match)).toBe(true);
    expect(await imports.confirmImport(db, owner, b, defaults(review))).toEqual({
      kind: "ok",
      imported: 2,
      skipped: 0,
    });

    const accounts = await db.select().from(account).where(eq(account.userId, owner));
    expect(accounts.map((x) => Number(x.balance))).toEqual([1050]);
    expect(await db.select().from(payor).where(eq(payor.userId, owner))).toHaveLength(1);
    expect(await db.select().from(provider).where(eq(provider.userId, owner))).toHaveLength(1);
    const rows = await db.select().from(transaction).where(eq(transaction.userId, owner));
    expect(rows).toHaveLength(4);
    expect(rows.every((r) => r.payorId || r.providerId)).toBe(true);
  });

  it("AC-19.15 a review left open while another was confirmed creates no second payor, provider or row", async () => {
    const owner = await user();
    const [a, b] = await stagedPair(owner);
    const stale = (await imports.getImportReview(db, owner, b))!;
    await imports.confirmImport(db, owner, a, defaults((await imports.getImportReview(db, owner, a))!));
    const [acct] = await db.select().from(account).where(eq(account.userId, owner));
    const result = await imports.confirmImport(db, owner, b, {
      ...defaults(stale),
      account: { kind: "existing", id: acct!.id },
    });
    expect(result).toEqual({ kind: "ok", imported: 2, skipped: 1 });
    expect(await db.select().from(payor).where(eq(payor.userId, owner))).toHaveLength(1);
    expect(await db.select().from(provider).where(eq(provider.userId, owner))).toHaveLength(1);
    const rows = await db.select().from(transaction).where(eq(transaction.userId, owner));
    expect(rows).toHaveLength(4);
    expect(rows.every((r) => r.payorId || r.providerId)).toBe(true);
  });

  it("AC-19.16 statements confirmed in any order leave the same balance", async () => {
    const months = [
      {
        opening: "100.00",
        rows: [
          ["2026-09-05", "50.00"],
          ["2026-09-20", "-30.00"],
        ],
      }, // → 120
      {
        opening: "120.00",
        rows: [
          ["2026-10-05", "-20.00"],
          ["2026-10-31", "10.00"],
        ],
      }, // → 110
      {
        opening: "110.00",
        rows: [
          ["2026-10-31", "-5.00"],
          ["2026-11-09", "-40.00"],
        ],
      }, // → 65
    ];
    await Promise.all(
      [
        [0, 1, 2],
        [2, 1, 0],
        [1, 2, 0],
      ].map(async (order) => {
        const owner = await user();
        for (const m of order) {
          const id = await upload(
            owner,
            `m${m}.pdf`,
            pdfWith({
              account: { institution: "Northwind Bank", last4: "4821", currency: "USD", kind: "checking" },
              openingBalance: months[m]!.opening,
              closingBalance: null,
              transactions: months[m]!.rows.map(([date, amount]) => ({
                date,
                amount,
                description: `ROW ${date} ${amount}`,
                counterparty: null,
                category: null,
              })),
            }),
          );
          await runImport(db, owner, id, TODAY);
          const review = (await imports.getImportReview(db, owner, id))!;
          expect(await imports.confirmImport(db, owner, id, defaults(review))).toMatchObject({ imported: 2 });
        }
        const accounts = await db.select().from(account).where(eq(account.userId, owner));
        expect([order, ...accounts.map((x) => Number(x.balance))]).toEqual([order, 65]);
      }),
    );
  });

  it("AC-19.16 an older CSV still counts in an account that opened without a known balance", async () => {
    const owner = await user();
    for (const row of ["12/05/2026,SHOP,-10.00", "11/05/2026,OLDER SHOP,-7.00"]) {
      const id = await upload(owner, "bank.csv", `Date,Description,Amount\n${row}`);
      await runImport(db, owner, id, TODAY);
      const review = (await imports.getImportReview(db, owner, id))!;
      const [acct] = await db.select().from(account).where(eq(account.userId, owner));
      await imports.confirmImport(db, owner, id, {
        ...defaults(review),
        ...(acct ? { account: { kind: "existing" as const, id: acct.id } } : {}),
      });
    }
    const accounts = await db.select().from(account).where(eq(account.userId, owner));
    expect(accounts.map((x) => Number(x.balance))).toEqual([-17]);
  });

  it("AC-19.7 a file that can't be read fails without creating anything", async () => {
    const owner = await user();
    const id = await upload(owner, "bad.pdf", new TextEncoder().encode("%PDF-1.4 [simulate-failure]"));
    await runImport(db, owner, id, TODAY);
    const review = await imports.getImportReview(db, owner, id);
    expect(review?.status).toBe("failed");
    expect(review?.error).toBe("We couldn't read this file");
    // It stays in the list for a day, so it doesn't vanish from several uploaded together.
    expect((await imports.listUnfinishedImports(db, owner)).map((i) => i.status)).toEqual(["failed"]);
    expect(await db.select().from(transaction).where(eq(transaction.userId, owner))).toHaveLength(0);

    const notPdf = await upload(owner, "fake.pdf", "just text");
    await runImport(db, owner, notPdf, TODAY);
    expect((await imports.getImportReview(db, owner, notPdf))?.status).toBe("failed");
  });

  it("only the owner can see, confirm or discard an import; other accounts can't be targeted", async () => {
    const owner = await user();
    const other = await user();
    const id = await upload(owner, "export.csv", CSV);
    await runImport(db, other, id, TODAY);
    expect((await imports.getImportJob(db, owner, id))?.status).toBe("extracting");
    await runImport(db, owner, id, TODAY);
    expect(await imports.getImportReview(db, other, id)).toBeNull();
    const review = (await imports.getImportReview(db, owner, id))!;
    expect(
      (
        await imports.confirmImport(db, other, id, {
          account: { kind: "new", name: "x" },
          transactionIds: [],
          create: [],
        })
      ).kind,
    ).toBe("not_found");
    const [foreign] = await db
      .insert(account)
      .values({
        userId: other,
        name: "Theirs",
        institution: "B",
        type: "checking",
        currency: "USD",
        balance: "0",
      })
      .returning({ id: account.id });
    const result = await imports.confirmImport(db, owner, id, {
      account: { kind: "existing", id: foreign!.id },
      transactionIds: review.transactions.map((t) => t.id),
      create: [],
    });
    expect(result.kind).toBe("invalid");
    expect(await imports.discardImport(db, other, id)).toBeNull();
    expect(await imports.getImportJob(db, owner, id)).not.toBeNull();
    await imports.discardImport(db, owner, id);
    expect(await imports.getImportJob(db, owner, id)).toBeNull();
  });

  it("limits uploads to 20 an hour, and the sweep clears files left behind", async () => {
    const owner = await user();
    for (let i = 0; i < 20; i++)
      await imports.createImportJob(db, owner, { fileName: "a.csv", blobPathname: `x/${i}.csv` });
    expect(await imports.createImportJob(db, owner, { fileName: "a.csv", blobPathname: "x/y.csv" })).toBe(
      "rate_limited",
    );
    const swept = await sweepImportOrphans(db, new Date(Date.now() + 2 * 60 * 60 * 1000));
    expect(swept).toBeGreaterThanOrEqual(20);
    const jobs = await db.select().from(importJob).where(eq(importJob.userId, owner));
    expect(jobs.every((j) => j.status === "failed" && j.blobPathname === null)).toBe(true);
  });
});

describe("P6 Assisted budgets", () => {
  const input: BudgetInput = {
    name: "Assisted 2027",
    startDate: "2027-01-01",
    endDate: "2027-12-31",
    baseCurrency: "USD",
    savingsTarget: "1000",
    minIncome: null,
    maxExpense: null,
  };

  it("AC-14.3 there is no suggestion without history", async () => {
    expect(await assistedDraft(db, await user(), TODAY)).toBeNull();
  });

  it("AC-14.1 AC-14.2 suggests from confirmed history and creates the kept lines", async () => {
    const owner = await user();
    const [acct] = await db
      .insert(account)
      .values({ userId: owner, name: "C", institution: "B", type: "checking", currency: "USD", balance: "0" })
      .returning({ id: account.id });
    const [landlord] = await db
      .insert(provider)
      .values({ userId: owner, name: "Landlord", category: "housing", currency: "USD" })
      .returning({ id: provider.id });
    const [acme] = await db
      .insert(payor)
      .values({ userId: owner, name: "Acme", category: "employer", currency: "USD" })
      .returning({ id: payor.id });
    const tx = (
      type: "income" | "expense",
      date: string,
      amount: string,
      status: "confirmed" | "pending" = "confirmed",
    ) => ({
      userId: owner,
      type,
      date,
      amount,
      currency: "USD",
      accountId: acct!.id,
      accountAmount: amount,
      status,
      payorId: type === "income" ? acme!.id : null,
      providerId: type === "expense" ? landlord!.id : null,
    });
    await db
      .insert(transaction)
      .values([
        tx("expense", "2026-10-03", "1000"),
        tx("expense", "2026-11-03", "1200"),
        tx("expense", "2026-12-03", "1100"),
        tx("expense", "2026-12-10", "9999", "pending"),
        tx("income", "2026-12-15", "3000"),
        tx("expense", "2024-01-01", "50"),
      ]);
    const draft = (await assistedDraft(db, owner, TODAY))!;
    expect(draft.currency).toBe("USD");
    expect(draft.recurring).toEqual([
      expect.objectContaining({
        entity: { kind: "provider", id: landlord!.id, name: "Landlord" },
        frequency: "monthly",
        amount: "1100.00",
        occurrences: 3,
        category: "Housing",
      }),
    ]);
    expect(draft.onceOnly.map((l) => l.entity.name)).toEqual(["Acme"]);

    const result = await budgets.createBudget(db, owner, input, [
      {
        kind: "expense",
        category: "Housing",
        name: "Landlord",
        payorId: null,
        providerId: landlord!.id,
        amount: "1150.00",
        schedule: { frequency: "monthly", expectedDate: null, weekday: null, dayOfMonth: 3, month: null },
      },
    ]);
    expect(result.kind).toBe("saved");
    if (result.kind !== "saved") return;
    const cats = await db.select().from(category).where(eq(category.budgetId, result.id));
    expect(cats.map((c) => [c.name, c.kind])).toEqual([["Housing", "expense"]]);
    const [item] = await db.select().from(budgetItem).where(eq(budgetItem.categoryId, cats[0]!.id));
    expect(item).toMatchObject({
      name: "Landlord",
      frequency: "monthly",
      amount: "1150.0000",
      providerId: landlord!.id,
    });
    expect(await db.select().from(bucket).where(eq(bucket.itemId, item!.id))).toHaveLength(12);
  });
});
