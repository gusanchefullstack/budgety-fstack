import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Database } from "@/lib/data/db";
import { account, payor, provider, transaction } from "@/db/schema";
import { statementPrefix } from "@/lib/domain/imports";
import { createAuthUser, deleteAuthUser } from "./support";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: () => undefined }));

let db: Database;
const created: string[] = [];
const imports = await import("@/lib/data/imports");
const { runImport } = await import("@/lib/imports/runImport");
const details = await import("@/lib/data/brandDetails");
const providers = await import("@/lib/data/providers");
const { takeDailyUse } = await import("@/lib/data/usage");
const blob = await import("@/lib/integrations/blob");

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

async function importCsv(owner: string, lines: string[]) {
  const pathname = `${statementPrefix(blob.blobEnv(), owner)}${crypto.randomUUID()}.csv`;
  await blob.putPrivate(pathname, new Blob([["Date,Description,Amount", ...lines].join("\n")]), "text/csv");
  const job = await imports.createImportJob(db, owner, { fileName: "x.csv", blobPathname: pathname });
  if (job === "rate_limited") throw new Error("rate limited");
  await runImport(db, owner, job.id, "2026-12-19");
  return (await imports.getImportReview(db, owner, job.id))!;
}

describe("D-134 brand details", () => {
  it("an import suggests details for new providers and saves them as reviewed", async () => {
    const owner = await user();
    const review = await importCsv(owner, [
      "12/01/2026,NORTHSTAR COFFEE SEATTLE WA,-5.00",
      "12/02/2026,NORTHSTAR FUEL 12,-30.00",
      "12/03/2026,CORNER MARKET,-9.00",
    ]);
    const byName = new Map(review.entities.map((e) => [e.name, e]));
    expect(byName.get("Northstar Coffee")?.details).toEqual({
      domain: "northstar.example",
      country: "US",
      city: "Seattle",
      state: "WA",
    });
    expect(byName.get("Corner Market")?.details).toBeNull();

    await imports.confirmImport(db, owner, review.id, {
      account: { kind: "new", name: "Checking" },
      transactionIds: review.transactions.map((t) => t.id),
      create: review.entities.map((e) => ({
        id: e.id,
        // Renamed, and its website cleared: nothing suggested for the old name is kept.
        name: e.name === "Northstar Fuel" ? "Somebody Else" : e.name,
        category: e.category,
        ...(e.name === "Northstar Fuel" ? { domain: null } : {}),
      })),
    });
    const rows = await db.select().from(provider).where(eq(provider.userId, owner));
    const saved = (name: string) => rows.find((r) => r.name === name);
    expect(saved("Northstar Coffee")).toMatchObject({
      domain: "northstar.example",
      country: "US",
      address: { city: "Seattle", state: "WA", street: "" },
    });
    expect(saved("Somebody Else")).toMatchObject({ domain: null, country: null, address: null });
    expect(saved("Corner Market")).toMatchObject({ domain: null, country: null, address: null });
    // Already asked during the import; only the renamed one can be asked about.
    const left = await details.itemsMissingDetails(db, owner, "provider");
    expect(left.map((i) => i.name)).toEqual(["Somebody Else"]);
  });

  it("a failed lookup doesn't stop the import", async () => {
    const extractor = await import("@/lib/agents/documentExtractor");
    const spy = vi
      .spyOn(extractor.documentExtractor(), "brandDetails")
      .mockRejectedValue(new Error("model down"));
    try {
      const review = await importCsv(await user(), ["12/01/2026,NORTHSTAR COFFEE,-5.00"]);
      expect(spy).toHaveBeenCalled();
      expect(review.status).toBe("review");
      expect(review.entities[0]?.details).toBeNull();
    } finally {
      spy.mockRestore();
    }
  });

  it("completing details fills only blanks, and only the user's own rows", async () => {
    const [owner, other] = [await user(), await user()];
    const add = async (userId: string, name: string, extra: object = {}) =>
      (
        await db
          .insert(provider)
          .values({ userId, name, category: "other", ...extra })
          .returning()
      )[0]!;
    const blank = await add(owner, "Northstar");
    const typed = await add(owner, "Mine", { domain: "mine.example" });
    const foreign = await add(other, "Northstar");
    const archived = await add(owner, "Old", { archivedAt: new Date() });
    const [acct] = await db
      .insert(account)
      .values({ userId: owner, name: "A", institution: "B", type: "checking", currency: "USD", balance: "0" })
      .returning();
    for (const description of ["NORTHSTAR SEATTLE WA", "NORTHSTAR SEATTLE WA", "NORTHSTAR 2 SEATTLE WA"])
      await db.insert(transaction).values({
        userId: owner,
        type: "expense",
        date: "2026-12-01",
        amount: "1",
        accountAmount: "1",
        currency: "USD",
        accountId: acct!.id,
        providerId: blank.id,
        description,
      });

    const items = await details.itemsMissingDetails(db, owner, "provider");
    expect(items.map((i) => i.name)).toEqual(["Northstar", "Mine"]);
    expect([...items[0]!.descriptions].sort()).toEqual(["NORTHSTAR 2 SEATTLE WA", "NORTHSTAR SEATTLE WA"]);
    expect(await details.countMissingDetails(db, owner, "provider")).toBe(2);
    const dismissed = await add(owner, "Dismissed");

    const found = { domain: "northstar.example", country: "US", city: "Seattle", state: "WA" };
    const saved = await details.applyDetails(
      db,
      owner,
      "provider",
      [blank, typed, foreign, archived].map((r) => ({ id: r.id, ...found })),
      [dismissed.id],
    );
    expect(saved).toBe(2);
    const get = async (id: string) => (await db.select().from(provider).where(eq(provider.id, id)))[0];
    expect(await get(blank.id)).toMatchObject({
      domain: "northstar.example",
      country: "US",
      address: { city: "Seattle", state: "WA" },
    });
    expect(await get(typed.id)).toMatchObject({ domain: "mine.example", country: "US" });
    expect(await get(foreign.id)).toMatchObject({ domain: null, country: null, address: null });
    expect(await get(archived.id)).toMatchObject({ domain: null });
    expect((await get(foreign.id))!.detailsCheckedAt).toBeNull();
    // Reviewed or dismissed: none is asked about again, until it gets another name.
    expect(await get(dismissed.id)).toMatchObject({ domain: null });
    expect(await details.countMissingDetails(db, owner, "provider")).toBe(0);
    const edit = { category: "other" as const, currency: "USD", country: null, address: null, domain: null };
    await providers.updateProvider(db, owner, dismissed.id, { name: "Dismissed", ...edit });
    expect(await details.countMissingDetails(db, owner, "provider")).toBe(0);
    await providers.updateProvider(db, owner, dismissed.id, { name: "Renamed", ...edit });
    expect(await details.countMissingDetails(db, owner, "provider")).toBe(1);
  });

  it("fills payors too, which have no address", async () => {
    const owner = await user();
    const [row] = await db
      .insert(payor)
      .values({ userId: owner, name: "Northstar", category: "employer", currency: "USD" })
      .returning();
    await details.applyDetails(db, owner, "payor", [
      { id: row!.id, domain: "northstar.example", country: "US", city: "Seattle", state: "WA" },
    ]);
    const [after] = await db.select().from(payor).where(eq(payor.id, row!.id));
    expect(after).toMatchObject({ domain: "northstar.example", country: "US" });
  });

  it("limits lookups per day", async () => {
    const owner = await user();
    const take = () => takeDailyUse(db, owner, "details:2026-12-19", 2);
    expect([await take(), await take(), await take()]).toEqual([1, 2, null]);
  });
});
