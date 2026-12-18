import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Database } from "@/lib/data/db";
import { parseListQuery } from "@/lib/domain/listQuery";
import { accountListSpec, payorListSpec, providerListSpec } from "@/lib/domain/entityLists";
import type { AccountInput } from "@/lib/data/accounts";
import type { PayorInput } from "@/lib/data/payors";
import type { ProviderInput } from "@/lib/data/providers";
import { createAuthUser, deleteAuthUser } from "./support";

vi.mock("server-only", () => ({}));

let db: Database;
const created: string[] = [];
const accounts = await import("@/lib/data/accounts");
const payors = await import("@/lib/data/payors");
const providers = await import("@/lib/data/providers");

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

const accountInput = (name: string, extra: Partial<AccountInput> = {}): AccountInput => ({
  name,
  institution: "Chase",
  type: "checking",
  currency: "USD",
  balance: "100.00",
  country: "US",
  domain: "chase.com",
  ...extra,
});
const payorInput = (name: string): PayorInput => ({
  name,
  category: "employer",
  currency: "USD",
  country: null,
  domain: null,
});
const providerInput = (name: string, extra: Partial<ProviderInput> = {}): ProviderInput => ({
  name,
  category: "telecom",
  currency: "USD",
  country: null,
  address: null,
  domain: null,
  ...extra,
});

async function addTransaction(
  userId: string,
  values: { accountId: string; type: "income" | "expense"; payorId?: string; providerId?: string },
): Promise<void> {
  await db.execute(sql`insert into "transaction" (user_id, type, date, amount, account_amount, currency, account_id, payor_id, provider_id)
    values (${userId}, ${values.type}, current_date, 10, 10, 'USD', ${values.accountId}, ${values.payorId ?? null}, ${values.providerId ?? null})`);
}

describe("F-09 Accounts", () => {
  it("AC-09.1 / AC-09.3 creates, edits and deletes an account without transactions", async () => {
    const owner = await user();
    const row = await accounts.createAccount(db, owner, accountInput("Everyday"));
    expect(row).toMatchObject({ name: "Everyday", source: "manual", balance: "100.0000", archivedAt: null });
    const edited = await accounts.updateAccount(
      db,
      owner,
      row.id,
      accountInput("Daily", { balance: "-42.5", currency: "EUR" }),
    );
    expect(edited).toMatchObject({ name: "Daily", balance: "-42.5000", currency: "EUR" });
    expect(await accounts.deleteAccount(db, owner, row.id)).toBe("deleted");
    expect(await accounts.getAccount(db, owner, row.id)).toBeNull();
  });

  it("AC-09.3 an account with transactions can't be deleted; archiving works", async () => {
    const owner = await user();
    const row = await accounts.createAccount(db, owner, accountInput("Main"));
    const work = await payors.createPayor(db, owner, payorInput("Acme"));
    await addTransaction(owner, { accountId: row.id, type: "income", payorId: work.id });
    expect(await accounts.deleteAccount(db, owner, row.id)).toBe("has_transactions");
    expect(await accounts.getAccount(db, owner, row.id)).not.toBeNull();
    expect(await accounts.setAccountArchived(db, owner, row.id, true)).toBe(true);
  });

  it("AC-09.3 the foreign key itself blocks deleting a used account (no app check involved)", async () => {
    const owner = await user();
    const row = await accounts.createAccount(db, owner, accountInput("Raw"));
    const shop = await providers.createProvider(db, owner, providerInput("Shop"));
    await addTransaction(owner, { accountId: row.id, type: "expense", providerId: shop.id });
    await expect(db.execute(sql`delete from account where id = ${row.id}`)).rejects.toMatchObject({
      cause: expect.objectContaining({ code: "23503" }),
    });
  });

  it("AC-09.4 archived accounts are hidden by default, shown with the Archived filter and never offered in pickers", async () => {
    const owner = await user();
    const kept = await accounts.createAccount(db, owner, accountInput("Kept"));
    const old = await accounts.createAccount(db, owner, accountInput("Old"));
    await accounts.setAccountArchived(db, owner, old.id, true);
    const active = await accounts.listAccounts(db, owner, parseListQuery(accountListSpec, {}));
    expect(active.rows.map((row) => row.id)).toEqual([kept.id]);
    const archived = await accounts.listAccounts(
      db,
      owner,
      parseListQuery(accountListSpec, { status: "archived" }),
    );
    expect(archived.rows.map((row) => row.id)).toEqual([old.id]);
    expect((await accounts.listSelectableAccounts(db, owner)).map((row) => row.id)).toEqual([kept.id]);
    await accounts.setAccountArchived(db, owner, old.id, false);
    expect((await accounts.listAccounts(db, owner, parseListQuery(accountListSpec, {}))).total).toBe(2);
  });
});

describe("F-10 Payors", () => {
  it("AC-10.1 / AC-10.3 creates, edits, and deletes only when no transaction uses the payor", async () => {
    const owner = await user();
    const free = await payors.createPayor(db, owner, payorInput("Freelance"));
    expect(
      (await payors.updatePayor(db, owner, free.id, { ...payorInput("Freelance Co"), category: "other" }))
        ?.category,
    ).toBe("other");
    expect(await payors.deletePayor(db, owner, free.id)).toBe("deleted");
    const job = await payors.createPayor(db, owner, payorInput("Employer"));
    const acct = await accounts.createAccount(db, owner, accountInput("Pay"));
    await addTransaction(owner, { accountId: acct.id, type: "income", payorId: job.id });
    expect(await payors.deletePayor(db, owner, job.id)).toBe("has_transactions");
  });

  it("AC-10.4 archived payors are hidden by default and not offered in transaction forms", async () => {
    const owner = await user();
    const a = await payors.createPayor(db, owner, payorInput("A"));
    const b = await payors.createPayor(db, owner, payorInput("B"));
    await payors.setPayorArchived(db, owner, b.id, true);
    expect(
      (await payors.listPayors(db, owner, parseListQuery(payorListSpec, {}))).rows.map((r) => r.id),
    ).toEqual([a.id]);
    expect(
      (await payors.listPayors(db, owner, parseListQuery(payorListSpec, { status: "archived" }))).rows.map(
        (r) => r.id,
      ),
    ).toEqual([b.id]);
    expect((await payors.listSelectablePayors(db, owner)).map((r) => r.id)).toEqual([a.id]);
  });
});

describe("F-11 Providers", () => {
  it("AC-11.3 a provider with transactions can't be deleted", async () => {
    const owner = await user();
    const shop = await providers.createProvider(
      db,
      owner,
      providerInput("Grocer", { category: "groceries" }),
    );
    const acct = await accounts.createAccount(db, owner, accountInput("Card", { type: "credit_card" }));
    await addTransaction(owner, { accountId: acct.id, type: "expense", providerId: shop.id });
    expect(await providers.deleteProvider(db, owner, shop.id)).toBe("has_transactions");
    const spare = await providers.createProvider(db, owner, providerInput("Spare"));
    expect(await providers.deleteProvider(db, owner, spare.id)).toBe("deleted");
  });

  it("AC-11.4 / AC-11.5 archived providers leave pickers; ★ toggles favorite and the Favorites filter shows only starred", async () => {
    const owner = await user();
    const star = await providers.createProvider(db, owner, providerInput("Star"));
    const plain = await providers.createProvider(db, owner, providerInput("Plain"));
    const gone = await providers.createProvider(db, owner, providerInput("Gone"));
    await providers.setProviderArchived(db, owner, gone.id, true);
    expect(await providers.toggleProviderFavorite(db, owner, star.id)).toBe(true);
    const favorites = await providers.listProvidersPage(
      db,
      owner,
      parseListQuery(providerListSpec, { favorite: "1" }),
    );
    expect(favorites.rows.map((r) => r.id)).toEqual([star.id]);
    expect(await providers.toggleProviderFavorite(db, owner, star.id)).toBe(false);
    expect((await providers.listSelectableProviders(db, owner)).map((r) => r.name)).toEqual([
      "Plain",
      "Star",
    ]);
    expect(plain.favorite).toBe(false);
  });
});

describe("F-12 List controls (accounts, payors, providers)", () => {
  it("AC-12.1 – AC-12.4 search, filter, sort and paginate with a total count", async () => {
    const owner = await user();
    for (let index = 1; index <= 25; index += 1) {
      await accounts.createAccount(
        db,
        owner,
        accountInput(`Acct ${String(index).padStart(2, "0")}`, {
          balance: String(index * 10),
          type: index % 5 === 0 ? "savings" : "checking",
          institution: index === 7 ? "Santander 50%_off" : "Chase",
        }),
      );
    }
    const first = await accounts.listAccounts(db, owner, parseListQuery(accountListSpec, {}));
    expect(first.total).toBe(25);
    expect(first.rows).toHaveLength(20);
    expect(first.rows[0]?.name).toBe("Acct 01");
    const second = await accounts.listAccounts(db, owner, parseListQuery(accountListSpec, { page: "2" }));
    expect(second.rows.map((r) => r.name)).toEqual(["Acct 21", "Acct 22", "Acct 23", "Acct 24", "Acct 25"]);
    const past = await accounts.listAccounts(
      db,
      owner,
      parseListQuery(accountListSpec, { page: "9", size: "10" }),
    );
    expect(past.page).toBe(3);
    const richest = await accounts.listAccounts(
      db,
      owner,
      parseListQuery(accountListSpec, { sort: "balance", dir: "desc", size: "10" }),
    );
    expect(richest.rows[0]?.name).toBe("Acct 25");
    const newest = await accounts.listAccounts(
      db,
      owner,
      parseListQuery(accountListSpec, { sort: "created", dir: "desc" }),
    );
    expect(newest.rows[0]?.name).toBe("Acct 25");
    const savings = await accounts.listAccounts(
      db,
      owner,
      parseListQuery(accountListSpec, { type: "savings" }),
    );
    expect(savings.total).toBe(5);
    const byInstitution = await accounts.listAccounts(
      db,
      owner,
      parseListQuery(accountListSpec, { q: "SANTANDER" }),
    );
    expect(byInstitution.rows.map((r) => r.name)).toEqual(["Acct 07"]);
    const literal = await accounts.listAccounts(db, owner, parseListQuery(accountListSpec, { q: "50%_" }));
    expect(literal.total).toBe(1);
    const wildcard = await accounts.listAccounts(db, owner, parseListQuery(accountListSpec, { q: "%" }));
    expect(wildcard.total).toBe(1);
    const none = await accounts.listAccounts(db, owner, parseListQuery(accountListSpec, { q: "zzz" }));
    expect(none).toEqual({ rows: [], total: 0, page: 1 });
  });

  it("AC-12.2 payor and provider lists filter by category", async () => {
    const owner = await user();
    await payors.createPayor(db, owner, payorInput("Job"));
    await payors.createPayor(db, owner, { ...payorInput("Tenant"), category: "tenant" });
    expect(
      (await payors.listPayors(db, owner, parseListQuery(payorListSpec, { category: "tenant" }))).rows.map(
        (r) => r.name,
      ),
    ).toEqual(["Tenant"]);
    await providers.createProvider(db, owner, providerInput("Power", { category: "utilities" }));
    await providers.createProvider(db, owner, providerInput("Phone"));
    expect(
      (
        await providers.listProvidersPage(
          db,
          owner,
          parseListQuery(providerListSpec, { category: "utilities" }),
        )
      ).rows.map((r) => r.name),
    ).toEqual(["Power"]);
  });
});

describe("D-068 ownership: another user can't read or change these rows", () => {
  it("every get, update, archive, favorite and delete is scoped to the owner", async () => {
    const owner = await user();
    const other = await user();
    const acct = await accounts.createAccount(db, owner, accountInput("Mine"));
    const pay = await payors.createPayor(db, owner, payorInput("Mine"));
    const prov = await providers.createProvider(db, owner, providerInput("Mine"));

    expect(await accounts.getAccount(db, other, acct.id)).toBeNull();
    expect(await accounts.updateAccount(db, other, acct.id, accountInput("Stolen"))).toBeNull();
    expect(await accounts.setAccountArchived(db, other, acct.id, true)).toBe(false);
    expect(await accounts.deleteAccount(db, other, acct.id)).toBe("not_found");
    expect((await accounts.listAccounts(db, other, parseListQuery(accountListSpec, {}))).total).toBe(0);

    expect(await payors.getPayor(db, other, pay.id)).toBeNull();
    expect(await payors.updatePayor(db, other, pay.id, payorInput("Stolen"))).toBeNull();
    expect(await payors.setPayorArchived(db, other, pay.id, true)).toBe(false);
    expect(await payors.deletePayor(db, other, pay.id)).toBe("not_found");

    expect(await providers.getProvider(db, other, prov.id)).toBeNull();
    expect(await providers.updateProvider(db, other, prov.id, providerInput("Stolen"))).toBeNull();
    expect(await providers.setProviderArchived(db, other, prov.id, true)).toBe(false);
    expect(await providers.toggleProviderFavorite(db, other, prov.id)).toBeNull();
    expect(await providers.deleteProvider(db, other, prov.id)).toBe("not_found");

    expect(await accounts.getAccount(db, owner, acct.id)).toMatchObject({ name: "Mine", archivedAt: null });
    expect(await payors.getPayor(db, owner, pay.id)).toMatchObject({ name: "Mine", archivedAt: null });
    expect(await providers.getProvider(db, owner, prov.id)).toMatchObject({ name: "Mine", favorite: false });
  });
});

describe("AC-08.4 account deletion still cascades with transactions present", () => {
  it("deleting the user removes accounts, payors, providers and transactions together", async () => {
    const owner = await createAuthUser(db, true);
    const acct = await accounts.createAccount(db, owner, accountInput("Main"));
    const job = await payors.createPayor(db, owner, payorInput("Job"));
    const shop = await providers.createProvider(db, owner, providerInput("Shop"));
    await addTransaction(owner, { accountId: acct.id, type: "income", payorId: job.id });
    await addTransaction(owner, { accountId: acct.id, type: "expense", providerId: shop.id });
    const { deleteUserAndData } = await import("@/lib/data/account");
    expect(await deleteUserAndData(db, owner)).toBe(true);
    for (const table of ["account", "payor", "provider", "transaction"]) {
      const result = await db.execute<{ n: number }>(
        sql`select count(*)::int as n from ${sql.identifier(table)} where user_id = ${owner}`,
      );
      expect(result.rows[0]?.n, table).toBe(0);
    }
  });
});
