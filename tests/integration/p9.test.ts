import { eq, inArray, isNull, and } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Database } from "@/lib/data/db";
import type { Profile } from "@/db/schema";
import {
  account,
  agentLog,
  alert,
  importJob,
  importRow,
  plaidConnection,
  profile as profileTable,
  profileInsight,
  provider,
  transaction,
  usageCounter,
} from "@/db/schema";
import { emptyAddress } from "@/lib/domain/address";
import { PLACES_DAILY_CALL_LIMIT, SEARCHED_CATEGORIES, type Point } from "@/lib/domain/places";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/analytics/server", () => ({ captureServerEvent: vi.fn() }));
// Counts calls to the (fake) Places API while keeping its answers.
const searchPlaces = vi.hoisted(() => vi.fn());
vi.mock("@/lib/integrations/places", async (importActual) => {
  const actual = await importActual<typeof import("@/lib/integrations/places")>();
  searchPlaces.mockImplementation(actual.searchPlaces);
  return { searchPlaces };
});

let db: Database;
const suggestions = await import("@/lib/data/suggestions");
const points: Point[] = [];
const callKeys: string[] = [];

beforeAll(async () => {
  const { createDb } = await import("@/lib/data/db");
  db = createDb(process.env.DATABASE_URL_TEST ?? "");
});

beforeEach(() => searchPlaces.mockClear());

afterAll(async () => {
  for (const point of points) await suggestions.clearPlacesCache(db, point);
  if (callKeys.length > 0)
    await db
      .delete(usageCounter)
      .where(and(isNull(usageCounter.userId), inArray(usageCounter.key, callKeys)));
});

// A profile at a point no other test uses, so the global cache starts empty for it.
function profileAt(): { profile: Profile; point: Point } {
  const point = { lat: 10 + Math.random() * 50, lng: -120 + Math.random() * 40 };
  points.push(point);
  const home = {
    ...emptyAddress,
    street: "1 Main St",
    city: "Somewhere",
    country: "United States",
    ...point,
  };
  return { profile: { homeAddress: home, jobAddress: null } as unknown as Profile, point };
}

function day(iso: string): Date {
  const now = new Date(`${iso}T12:00:00Z`);
  callKeys.push(suggestions.placesCallsKey(now));
  return now;
}

describe("Places suggestions (F-07)", () => {
  it("AC-07.4 a repeat lookup for the same address and categories is served from places_cache, with no API call", async () => {
    const { profile } = profileAt();
    const now = day("2031-01-10");
    const first = await suggestions.suggestionsFor(db, profile, now);
    expect(searchPlaces).toHaveBeenCalledTimes(SEARCHED_CATEGORIES.length);
    expect(first?.map((suggestion) => suggestion.name)).toContain("Con Edison");

    searchPlaces.mockClear();
    // The page load and then saveFavoritesAction's check both read the cache.
    expect(await suggestions.suggestionsFor(db, profile, now)).toEqual(first);
    expect(await suggestions.suggestionsFor(db, profile, new Date(now.getTime() + 29 * 86_400_000))).toEqual(
      first,
    );
    expect(searchPlaces).not.toHaveBeenCalled();
  });

  it("AC-07.4 a cached lookup older than 30 days searches again", async () => {
    const { profile } = profileAt();
    const now = day("2031-02-01");
    await suggestions.suggestionsFor(db, profile, now);
    searchPlaces.mockClear();
    await suggestions.suggestionsFor(db, profile, day("2031-03-04"));
    expect(searchPlaces).toHaveBeenCalledTimes(SEARCHED_CATEGORIES.length);
  });

  it("AC-07.4 a failed category is left out and not cached, so the next lookup retries only that category", async () => {
    const { profile } = profileAt();
    const now = day("2031-04-01");
    searchPlaces.mockImplementationOnce(async () => {
      throw new Error("HTTP 500");
    });
    const first = await suggestions.suggestionsFor(db, profile, now);
    expect(first?.some((suggestion) => suggestion.category === "utilities")).toBe(false);
    searchPlaces.mockClear();
    const second = await suggestions.suggestionsFor(db, profile, now);
    expect(searchPlaces).toHaveBeenCalledTimes(1);
    expect(second?.some((suggestion) => suggestion.category === "utilities")).toBe(true);
  });

  it("R-06 past the daily Places call limit no search runs and no suggestions are shown", async () => {
    const { profile } = profileAt();
    const now = day("2031-05-01");
    const usage = await import("@/lib/data/usage");
    await usage.addToAppCounter(db, suggestions.placesCallsKey(now), PLACES_DAILY_CALL_LIMIT - 1);
    expect(await suggestions.suggestionsFor(db, profile, now)).toEqual([]);
    expect(searchPlaces).not.toHaveBeenCalled();
    const [row] = await db
      .select({ value: usageCounter.value })
      .from(usageCounter)
      .where(and(isNull(usageCounter.userId), eq(usageCounter.key, suggestions.placesCallsKey(now))));
    expect(row?.value).toBe(PLACES_DAILY_CALL_LIMIT - 1);
  });

  it("AC-07.3 no home or job address gives no lookup", async () => {
    const profile = { homeAddress: null, jobAddress: { ...emptyAddress } } as unknown as Profile;
    expect(await suggestions.suggestionsFor(db, profile, day("2031-06-01"))).toBeNull();
    expect(searchPlaces).not.toHaveBeenCalled();
  });
});

describe("Offer Scout and weekly digest (F-26)", () => {
  const users: string[] = [];
  const DAY = 86_400_000;
  let prevFlag: string | undefined;

  beforeAll(() => {
    prevFlag = process.env.FEATURE_OFFERS;
    process.env.FEATURE_OFFERS = "true";
  });
  afterAll(async () => {
    process.env.FEATURE_OFFERS = prevFlag;
    const { deleteAuthUser } = await import("./support");
    for (const id of users) await deleteAuthUser(db, id);
  });

  async function person(opts: { digest?: boolean; hobbies?: string[] } = {}): Promise<string> {
    const { createAuthUser } = await import("./support");
    const { ensureProfile } = await import("@/lib/data/profile");
    const id = await createAuthUser(db, true);
    users.push(id);
    await ensureProfile(db, { userId: id, avatarUrl: null, passwordChangedAt: new Date() });
    await db
      .update(profileTable)
      .set({ digestEmail: opts.digest ?? false, firstName: "Dana", timezone: "America/New_York" })
      .where(eq(profileTable.userId, id));
    if (opts.hobbies)
      await db.insert(profileInsight).values({
        userId: id,
        family: [],
        hobbies: opts.hobbies,
        routines: { weekday: [], weekend: [] },
        transcript: "",
      });
    return id;
  }

  async function favorite(
    userId: string,
    name: string,
    domain: string | null,
    pageUrl: string | null = null,
  ) {
    const [row] = await db
      .insert(provider)
      .values({ userId, name, category: "groceries", domain, favorite: true, offerPageUrl: pageUrl })
      .returning({ id: provider.id });
    return row!.id;
  }

  // A day in a far month (its own AI meter) that is this user's weekly slot.
  async function slotDay(userId: string, month: string): Promise<Date> {
    const { weeklySlot, daySlot } = await import("@/lib/jobs/dispatch");
    let now = new Date(`${month}-01T09:00:00Z`);
    while (daySlot(now) !== weeklySlot(userId)) now = new Date(now.getTime() + DAY);
    return now;
  }

  it("AC-26.1 favoriting looks up the provider's offers page once and stores its URL, metered with the search", async () => {
    const { discoverOffersPage } = await import("@/lib/data/offers");
    const { fakeScout } = await import("@/lib/agents/offerScout");
    const id = await person();
    const pid = await favorite(id, "Trader Joe's", "traderjoes.com");
    const now = new Date("2032-01-05T09:00:00Z");
    expect(await discoverOffersPage(db, fakeScout, id, pid, now)).toBe("https://www.traderjoes.com/deals");
    const [row] = await db.select({ url: provider.offerPageUrl }).from(provider).where(eq(provider.id, pid));
    expect(row?.url).toBe("https://www.traderjoes.com/deals");
    // Already has a page: no second lookup.
    expect(await discoverOffersPage(db, fakeScout, id, pid, now)).toBeNull();
    const logs = await db
      .select()
      .from(agentLog)
      .where(and(eq(agentLog.userId, id), eq(agentLog.agent, "AG-06")));
    expect(logs).toHaveLength(1);
    expect(Number(logs[0]!.costUsd)).toBeGreaterThan(0.01);
  });

  it("AC-26.1 a failed lookup stores nothing and is logged", async () => {
    const { discoverOffersPage } = await import("@/lib/data/offers");
    const { fakeScout } = await import("@/lib/agents/offerScout");
    const id = await person();
    const pid = await favorite(id, "Failing Co", "failing.example");
    expect(await discoverOffersPage(db, fakeScout, id, pid, new Date("2032-01-06T09:00:00Z"))).toBeNull();
    const logs = await db
      .select()
      .from(agentLog)
      .where(and(eq(agentLog.userId, id), eq(agentLog.level, "error")));
    expect(logs.map((l) => l.message)).toEqual(["offers page lookup failed"]);
  });

  it("AC-26.1 AC-28.1 the weekly run stores offers once and raises one alert per new offer", async () => {
    const { scoutOffers } = await import("@/lib/jobs/dispatch");
    const { fakeScout } = await import("@/lib/agents/offerScout");
    const { listOffers } = await import("@/lib/data/offers");
    const id = await person({ hobbies: ["cycling"] });
    await favorite(id, "Trader Joe's", "traderjoes.com", "https://www.traderjoes.com/deals");
    await favorite(id, "Corner Market", null);
    const now = await slotDay(id, "2032-02");
    const deps = { batch: {} as never, send: vi.fn(), scout: fakeScout };
    const first = await scoutOffers(db, deps, now, { only: [id] });
    expect(first).toEqual({ offers: "ran", scouted: 1, found: 2 });
    const offers = await listOffers(db, id, now);
    expect(offers.map((o) => [o.provider?.name ?? null, o.title, o.isNew])).toEqual([
      [null, "Free cycling class", true],
      ["Trader Joe's", "Trader Joe's member savings", true],
    ]);
    const alerts = await db
      .select()
      .from(alert)
      .where(and(eq(alert.userId, id), eq(alert.kind, "offer")));
    expect(alerts).toHaveLength(2);
    expect(alerts.every((a) => a.href === "/advisor?tab=offers")).toBe(true);

    // The same day again does nothing; next week finds the same offers and adds no duplicates.
    expect(await scoutOffers(db, deps, now, { only: [id] })).toEqual({ offers: "ran", scouted: 0, found: 0 });
    const nextWeek = new Date(now.getTime() + 7 * DAY);
    expect(await scoutOffers(db, deps, nextWeek, { only: [id] })).toEqual({
      offers: "ran",
      scouted: 1,
      found: 0,
    });
    expect(await listOffers(db, id, nextWeek)).toHaveLength(2);
  });

  it("AC-28.3 the Offer Scout pauses from 80% of the monthly AI cap", async () => {
    const { scoutOffers } = await import("@/lib/jobs/dispatch");
    const { fakeScout } = await import("@/lib/agents/offerScout");
    const { aiSpendKey } = await import("@/lib/domain/aiBudget");
    const usage = await import("@/lib/data/usage");
    const id = await person();
    await favorite(id, "Trader Joe's", "traderjoes.com", "https://www.traderjoes.com/deals");
    const now = await slotDay(id, "2032-03");
    callKeys.push(aiSpendKey(now));
    await usage.addToAppCounter(db, aiSpendKey(now), 8.5);
    const scout = { ...fakeScout, scout: vi.fn(fakeScout.scout) };
    expect(await scoutOffers(db, { batch: {} as never, send: vi.fn(), scout }, now, { only: [id] })).toEqual({
      offers: "paused",
      scouted: 0,
      found: 0,
    });
    expect(scout.scout).not.toHaveBeenCalled();
  });

  it("AC-26.3 one digest a week when it is on; none when off, nothing new, or already sent", async () => {
    const { scoutOffers, sendDigests } = await import("@/lib/jobs/dispatch");
    const { fakeScout } = await import("@/lib/agents/offerScout");
    const on = await person({ digest: true });
    const off = await person({ digest: false });
    for (const id of [on, off])
      await favorite(id, "Trader Joe's", "traderjoes.com", "https://www.traderjoes.com/deals");
    for (const id of [on, off]) {
      const now = await slotDay(id, "2032-04");
      const send = vi.fn();
      await scoutOffers(db, { batch: {} as never, send, scout: fakeScout }, now, { only: [id] });
      expect(await sendDigests(db, { batch: {} as never, send }, now, { only: [id] })).toBe(
        id === on ? 1 : 0,
      );
      if (id === on) {
        expect(send).toHaveBeenCalledTimes(1);
        expect(send.mock.calls[0]![0]).toMatchObject({
          to: `it-${on}@example.com`,
          subject: "Your Budgety week: 1 new offer",
        });
        // Same day again: already sent.
        expect(await sendDigests(db, { batch: {} as never, send }, now, { only: [id] })).toBe(0);
        // Two weeks on, nothing new and no other alerts: no email.
        const later = new Date(now.getTime() + 14 * DAY);
        expect(await sendDigests(db, { batch: {} as never, send }, later, { only: [id] })).toBe(0);
        expect(send).toHaveBeenCalledTimes(1);
      }
    }
  });
});

describe("Plaid Sandbox import (F-20, fake bank)", () => {
  const users: string[] = [];
  afterAll(async () => {
    const { deleteAuthUser } = await import("./support");
    for (const id of users) await deleteAuthUser(db, id);
  });

  async function person(): Promise<string> {
    const { createAuthUser } = await import("./support");
    const id = await createAuthUser(db, true);
    users.push(id);
    return id;
  }

  async function connId(userId: string): Promise<string> {
    const [row] = await db
      .select({ id: plaidConnection.id })
      .from(plaidConnection)
      .where(eq(plaidConnection.userId, userId));
    return row!.id;
  }

  async function reviews(userId: string) {
    return db
      .select()
      .from(importJob)
      .where(and(eq(importJob.userId, userId), eq(importJob.status, "review")));
  }

  async function confirmAll(
    userId: string,
    jobId: string,
    choice: { kind: "new"; name: string } | { kind: "existing"; id: string },
  ) {
    const { confirmImport } = await import("@/lib/data/imports");
    const rows = await db.select().from(importRow).where(eq(importRow.importJobId, jobId));
    return confirmImport(db, userId, jobId, {
      account: choice,
      transactionIds: rows.filter((r) => r.kind === "transaction" && !r.duplicate).map((r) => r.id),
      create: [],
    });
  }

  it("AC-20.1 AC-20.2 linking keeps the item sealed and stages one review per account; nothing is in the ledger yet", async () => {
    const { connectBank } = await import("@/lib/data/plaid");
    const { fakePlaid } = await import("@/lib/integrations/plaid");
    const id = await person();
    const result = await connectBank(db, fakePlaid, id, "fake-public-sandbox");
    expect(result.kind).toBe("ok");
    if (result.kind !== "ok") return;
    expect(result.view.institution).toBe("First Platypus Bank");
    expect(result.view.accounts.map((a) => [a.name, a.mask, a.kind])).toEqual([
      ["Plaid Checking", "0000", "checking"],
      ["Plaid Saving", "1111", "savings"],
      ["Plaid Credit Card", "3333", "credit"],
    ]);
    expect(result.sync).toEqual({ kind: "ok", reviews: 3, transactions: 7 });

    const [conn] = await db.select().from(plaidConnection).where(eq(plaidConnection.userId, id));
    expect(conn!.accessTokenEnc.startsWith("v1:")).toBe(true);
    expect(conn!.accessTokenEnc).not.toContain("fake-access");
    expect(conn!.cursor).toBe("c1");

    const jobs = await reviews(id);
    expect(jobs.map((j) => [j.source, j.fileName, j.counts.transactions]).sort()).toEqual([
      ["plaid", "First Platypus Bank · Plaid Checking ····0000", 4],
      ["plaid", "First Platypus Bank · Plaid Credit Card ····3333", 2],
      ["plaid", "First Platypus Bank · Plaid Saving ····1111", 1],
    ]);
    expect(await db.select().from(transaction).where(eq(transaction.userId, id))).toHaveLength(0);
    // D-126: the same bank twice is refused, and the extra item revoked.
    const port = { ...fakePlaid, remove: vi.fn<(token: string) => Promise<void>>(async () => undefined) };
    expect(await connectBank(db, port, id, "fake-public-sandbox")).toEqual({
      kind: "duplicate",
      institution: "First Platypus Bank",
    });
    expect(port.remove).toHaveBeenCalledTimes(1);
  });

  it("AC-19.12 a bank review offers and joins a transfer like a statement does (D-144)", async () => {
    const { connectBank } = await import("@/lib/data/plaid");
    const { fakePlaid } = await import("@/lib/integrations/plaid");
    const { confirmImport, getImportReview } = await import("@/lib/data/imports");
    const id = await person();
    await connectBank(db, fakePlaid, id, "fake-public-sandbox");
    const job = (await reviews(id)).find((j) => j.fileName.includes("Credit Card"))!;
    const rows = await db.select().from(importRow).where(eq(importRow.importJobId, job.id));
    const staged = rows.find((r) => r.kind === "account")!.payload as { currentCents: number };
    const groceries = rows.find(
      (r) => r.kind === "transaction" && (r.payload as { description: string }).description.includes("WHOLE"),
    )!.payload as { date: string; cents: number };
    expect(groceries.cents).toBe(-8940);

    // The same 89.40 already saved as money into another account of the user's, two days later.
    const [wallet] = await db
      .insert(account)
      .values({
        userId: id,
        name: "Wallet",
        institution: "Cash",
        type: "checking",
        currency: "USD",
        balance: "89.40",
      })
      .returning({ id: account.id });
    const day = new Date(Date.parse(groceries.date) + 2 * 86_400_000).toISOString().slice(0, 10);
    const [saved] = await db
      .insert(transaction)
      .values({
        userId: id,
        type: "income",
        date: day,
        amount: "89.40",
        currency: "USD",
        accountId: wallet!.id,
        accountAmount: "89.40",
        status: "confirmed",
      })
      .returning({ id: transaction.id });

    const review = (await getImportReview(db, id, job.id))!;
    const row = review.transactions.find((t) => t.description.includes("WHOLE"))!;
    expect(row.transfer).toMatchObject({ kind: "match", transactionId: saved!.id, accountName: "Wallet" });
    const result = await confirmImport(db, id, job.id, {
      account: { kind: "new", name: "Card" },
      transactionIds: review.transactions.filter((t) => !t.duplicate).map((t) => t.id),
      create: [],
      transfers: { [row.id]: { kind: "match", transactionId: saved!.id } },
    });
    expect(result).toMatchObject({ kind: "ok", imported: 2 });
    const [card] = await db
      .select()
      .from(account)
      .where(and(eq(account.userId, id), eq(account.name, "Card")));
    // The linked account still ends at the bank's balance; the wallet didn't move.
    expect(Math.round(Number(card!.balance) * 100)).toBe(staged.currentCents);
    const [wal] = await db.select().from(account).where(eq(account.id, wallet!.id));
    expect(Number(wal!.balance)).toBeCloseTo(89.4);
    const [joined] = await db.select().from(transaction).where(eq(transaction.id, saved!.id));
    expect(joined).toMatchObject({ type: "transfer", accountId: card!.id, toAccountId: wallet!.id });
  });

  it("AC-20.2 AC-20.3 confirming creates the linked account at the bank's balance; a refresh stages only new rows", async () => {
    const { connectBank, syncConnection } = await import("@/lib/data/plaid");
    const { fakePlaid } = await import("@/lib/integrations/plaid");
    const id = await person();
    await connectBank(db, fakePlaid, id, "fake-public-sandbox");
    const checking = (await reviews(id)).find((j) => j.fileName.includes("Checking"))!;
    expect(await confirmAll(id, checking.id, { kind: "new", name: "Checking" })).toEqual({
      kind: "ok",
      imported: 4,
      skipped: 0,
    });

    const [acct] = await db.select().from(account).where(eq(account.userId, id));
    expect(acct!.source).toBe("plaid");
    expect(acct!.plaidAccountId).toMatch(/-chk$/);
    expect(Number(acct!.balance)).toBe(110);
    const txs = await db.select().from(transaction).where(eq(transaction.userId, id));
    expect(txs.every((t) => t.source === "plaid" && t.plaidTransactionId)).toBe(true);

    // The refresh sends two new rows and one already imported: the checking review matches the account and
    // flags the repeat; nothing goes into the ledger until it is confirmed.
    const refreshed = await syncConnection(db, fakePlaid, id, await connId(id));
    expect(refreshed).toEqual({ kind: "ok", reviews: 2, transactions: 2 });
    const jobs = (await reviews(id)).filter((j) => j.id !== checking.id && j.createdAt > checking.createdAt);
    const newChecking = jobs.find((j) => j.fileName.includes("Checking"))!;
    const rows = await db.select().from(importRow).where(eq(importRow.importJobId, newChecking.id));
    const staged = rows.find((r) => r.kind === "account")!.payload as { matchId: string };
    expect(staged.matchId).toBe(acct!.id);
    expect(
      rows
        .filter((r) => r.kind === "transaction")
        .map((r) => r.duplicate)
        .sort(),
    ).toEqual([false, true]);
    expect(await confirmAll(id, newChecking.id, { kind: "existing", id: acct!.id })).toEqual({
      kind: "ok",
      imported: 1,
      skipped: 0,
    });
    expect(await db.select().from(transaction).where(eq(transaction.userId, id))).toHaveLength(5);

    // Nothing new: no review.
    expect(await syncConnection(db, fakePlaid, id, await connId(id))).toEqual({
      kind: "ok",
      reviews: 0,
      transactions: 0,
    });
  });

  it("AC-20.3 two refreshes at once stage once", async () => {
    const { connectBank, syncConnection } = await import("@/lib/data/plaid");
    const { fakePlaid } = await import("@/lib/integrations/plaid");
    const id = await person();
    await connectBank(db, fakePlaid, id, "fake-public-sandbox");
    const before = (await reviews(id)).length;
    const results = await Promise.all([
      syncConnection(db, fakePlaid, id, await connId(id)),
      syncConnection(db, fakePlaid, id, await connId(id)),
    ]);
    expect(results.map((r) => r.kind).sort()).toEqual(["busy", "ok"]);
    expect((await reviews(id)).length).toBe(before + 2);
  });

  it("AC-20.4 disconnecting revokes the item once and keeps what was imported", async () => {
    const { connectBank, disconnectBank } = await import("@/lib/data/plaid");
    const { fakePlaid } = await import("@/lib/integrations/plaid");
    const id = await person();
    const port = { ...fakePlaid, remove: vi.fn<(token: string) => Promise<void>>(async () => undefined) };
    await connectBank(db, port, id, "fake-public-sandbox");
    const checking = (await reviews(id)).find((j) => j.fileName.includes("Checking"))!;
    await confirmAll(id, checking.id, { kind: "new", name: "Checking" });
    const cid = await connId(id);
    expect(await disconnectBank(db, port, id, cid)).toBe("ok");
    expect(port.remove).toHaveBeenCalledTimes(1);
    expect(port.remove.mock.calls[0]![0]).toMatch(/^fake-access-/);
    expect(await db.select().from(plaidConnection).where(eq(plaidConnection.userId, id))).toHaveLength(0);
    expect(await db.select().from(account).where(eq(account.userId, id))).toHaveLength(1);
    expect(await disconnectBank(db, port, id, cid)).toBe("none");
  });

  it("AC-20.4 a failed revoke keeps the connection to try again", async () => {
    const { connectBank, disconnectBank } = await import("@/lib/data/plaid");
    const { fakePlaid, PlaidCallError } = await import("@/lib/integrations/plaid");
    const id = await person();
    const port = {
      ...fakePlaid,
      remove: vi.fn(async () => Promise.reject(new PlaidCallError("INTERNAL_SERVER_ERROR", "remove"))),
    };
    await connectBank(db, port, id, "fake-public-sandbox");
    expect(await disconnectBank(db, port, id, await connId(id))).toEqual({ error: "INTERNAL_SERVER_ERROR" });
    expect(await db.select().from(plaidConnection).where(eq(plaidConnection.userId, id))).toHaveLength(1);
  });

  it("AC-20.4 deleting the account revokes the item before the rows go", async () => {
    const { connectBank, revokeBankItems } = await import("@/lib/data/plaid");
    const { deleteUserAndData } = await import("@/lib/data/account");
    const { fakePlaid } = await import("@/lib/integrations/plaid");
    const id = await person();
    const port = { ...fakePlaid, remove: vi.fn<(token: string) => Promise<void>>(async () => undefined) };
    await connectBank(db, port, id, "fake-public-sandbox");
    await revokeBankItems(db, port, id);
    expect(port.remove).toHaveBeenCalledTimes(1);
    expect(await deleteUserAndData(db, id)).toBe(true);
    expect(await db.select().from(plaidConnection).where(eq(plaidConnection.userId, id))).toHaveLength(0);
  });
});

describe("Several banks (D-126)", () => {
  const users: string[] = [];
  afterAll(async () => {
    const { deleteAuthUser } = await import("./support");
    for (const id of users) await deleteAuthUser(db, id);
  });

  it("AC-20.1 connects a second bank alongside the first; each refreshes and disconnects on its own", async () => {
    const { createAuthUser } = await import("./support");
    const { bankConnectionViews, connectBank, disconnectBank, syncConnection } =
      await import("@/lib/data/plaid");
    const { fakePlaid } = await import("@/lib/integrations/plaid");
    const id = await createAuthUser(db, true);
    users.push(id);
    await connectBank(db, fakePlaid, id, "fake-public-sandbox-1");
    const second = await connectBank(db, fakePlaid, id, "fake-public-sandbox-2");
    expect(second.kind).toBe("ok");
    if (second.kind !== "ok") return;
    // D-127: eight bank and credit accounts; the auto loan isn't linked.
    expect(second.view.accounts).toHaveLength(8);
    expect(second.sync).toEqual({ kind: "ok", reviews: 2, transactions: 2 });
    const views = await bankConnectionViews(db, id);
    expect(views.map((v) => v.institution)).toEqual(["First Platypus Bank", "First Gingham Credit Union"]);

    // Refreshing the first bank leaves the second alone.
    expect(await syncConnection(db, fakePlaid, id, views[0]!.id)).toMatchObject({ kind: "ok", reviews: 2 });
    expect(await syncConnection(db, fakePlaid, id, views[1]!.id)).toEqual({
      kind: "ok",
      reviews: 0,
      transactions: 0,
    });

    // Another user's connection id does nothing.
    const other = await createAuthUser(db, true);
    users.push(other);
    expect(await syncConnection(db, fakePlaid, other, views[0]!.id)).toEqual({ kind: "none" });
    expect(await disconnectBank(db, fakePlaid, other, views[0]!.id)).toBe("none");

    expect(await disconnectBank(db, fakePlaid, id, views[0]!.id)).toBe("ok");
    expect((await bankConnectionViews(db, id)).map((v) => v.institution)).toEqual([
      "First Gingham Credit Union",
    ]);
  });

  it("D-126 allows up to five banks; the sixth is refused before Plaid is called", async () => {
    const { createAuthUser } = await import("./support");
    const { connectBank } = await import("@/lib/data/plaid");
    const { seal } = await import("@/lib/crypto/secretBox");
    const { fakePlaid } = await import("@/lib/integrations/plaid");
    const id = await createAuthUser(db, true);
    users.push(id);
    await db.insert(plaidConnection).values(
      [1, 2, 3, 4, 5].map((n) => ({
        userId: id,
        itemId: `limit-${id}-${n}`,
        accessTokenEnc: seal(`fake-access-limit-${n}`),
        institution: `Bank ${n}`,
      })),
    );
    const port = { ...fakePlaid, exchange: vi.fn(fakePlaid.exchange) };
    expect(await connectBank(db, port, id, "fake-public-sandbox")).toEqual({ kind: "limit" });
    expect(port.exchange).not.toHaveBeenCalled();
  });
});

describe("Voice minutes (F-06 AC-06.4, D-124)", () => {
  // The counter is app-wide, so each test uses a month of its own far in the future.
  const months: Date[] = [];
  const freshMonth = async () => {
    const now = new Date(
      Date.UTC(2100 + Math.floor(Math.random() * 800), Math.floor(Math.random() * 12), 15),
    );
    const { voiceKey } = await import("@/lib/data/voice");
    await db
      .delete(usageCounter)
      .where(and(isNull(usageCounter.userId), eq(usageCounter.key, voiceKey(now))));
    months.push(now);
    return now;
  };
  afterAll(async () => {
    const { voiceKey } = await import("@/lib/data/voice");
    const keys = months.map(voiceKey);
    if (keys.length)
      await db.delete(usageCounter).where(and(isNull(usageCounter.userId), inArray(usageCounter.key, keys)));
  });

  it("AC-06.4 each mic session takes a minute; at 15 the mic is used up until next month", async () => {
    const { takeVoiceMinute, voiceState } = await import("@/lib/data/voice");
    const now = await freshMonth();
    expect(await voiceState(db, now)).toEqual({ available: true, minutesLeft: 15 });
    expect(await takeVoiceMinute(db, now)).toBe(14);
    expect(await voiceState(db, now)).toEqual({ available: true, minutesLeft: 14 });
    // Fifteen quick clicks at once: only the 14 minutes left are handed out.
    const results = await Promise.all(Array.from({ length: 15 }, () => takeVoiceMinute(db, now)));
    expect(results.filter((r) => r !== null)).toHaveLength(14);
    expect(results.filter((r) => r === null)).toHaveLength(1);
    expect(await voiceState(db, now)).toEqual({ available: false, minutesLeft: 0 });
    expect(await takeVoiceMinute(db, now)).toBeNull();
    // A new month starts over.
    const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
    months.push(next);
    const { voiceKey } = await import("@/lib/data/voice");
    await db
      .delete(usageCounter)
      .where(and(isNull(usageCounter.userId), eq(usageCounter.key, voiceKey(next))));
    expect(await voiceState(db, next)).toEqual({ available: true, minutesLeft: 15 });
  });

  it("D-124 a failed token request gives the minute back", async () => {
    const { refundVoiceMinute, takeVoiceMinute, voiceState } = await import("@/lib/data/voice");
    const now = await freshMonth();
    await takeVoiceMinute(db, now);
    await refundVoiceMinute(db, now);
    expect(await voiceState(db, now)).toEqual({ available: true, minutesLeft: 15 });
  });
});
