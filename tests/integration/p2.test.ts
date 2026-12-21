import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Database } from "@/lib/data/db";
import { emptyAddress } from "@/lib/domain/address";
import { mockSuggestionsNear } from "@/lib/mock/places";
import { createAuthUser, deleteAuthUser } from "./support";

vi.mock("server-only", () => ({}));

let db: Database;
const created: string[] = [];
const near = {
  ...emptyAddress,
  street: "1 Main St",
  city: "New York",
  state: "NY",
  country: "United States",
};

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
  const { ensureProfile } = await import("@/lib/data/profile");
  await ensureProfile(db, { userId: id, avatarUrl: null, passwordChangedAt: new Date() });
  return id;
}

async function count(table: string, userId: string): Promise<number> {
  const result = await db.execute<{ n: number }>(
    sql`select count(*)::int as n from ${sql.identifier(table)} where user_id = ${userId}`,
  );
  return result.rows[0]?.n ?? 0;
}

describe("favorites from suggestions (F-07)", () => {
  it("AC-07.2 creates one favorite provider per selection with its category and address", async () => {
    const { saveFavoriteSuggestions, listProviders } = await import("@/lib/data/providers");
    const id = await user();
    const picks = mockSuggestionsNear(near).slice(0, 3);
    expect(await saveFavoriteSuggestions(db, id, picks)).toEqual({ created: 3, marked: 0 });
    const rows = await listProviders(db, id);
    expect(rows).toHaveLength(3);
    for (const pick of picks) {
      const row = rows.find((candidate) => candidate.name === pick.name);
      expect(row).toMatchObject({ favorite: true, category: pick.category, placeId: pick.placeId });
      expect(row?.address?.street).toBe(pick.address.street);
    }
  });

  it("AC-07.5 marks an existing provider with the same name and address as favorite instead of duplicating it", async () => {
    const { saveFavoriteSuggestions, listProviders } = await import("@/lib/data/providers");
    const { provider } = await import("@/db/schema");
    const id = await user();
    const [pick] = mockSuggestionsNear(near);
    if (!pick) throw new Error("no suggestion");
    await db
      .insert(provider)
      .values({ userId: id, name: pick.name.toUpperCase(), category: "other", address: pick.address });
    expect(await saveFavoriteSuggestions(db, id, [pick])).toEqual({ created: 0, marked: 1 });
    expect(await saveFavoriteSuggestions(db, id, [pick])).toEqual({ created: 0, marked: 1 });
    const rows = await listProviders(db, id);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.favorite).toBe(true);
  });

  it("rule 1: one user's favorites never touch another user's providers", async () => {
    const { saveFavoriteSuggestions, listProviders } = await import("@/lib/data/providers");
    const alice = await user();
    const bob = await user();
    const picks = mockSuggestionsNear(near).slice(0, 2);
    await saveFavoriteSuggestions(db, alice, picks);
    await saveFavoriteSuggestions(db, bob, picks.slice(0, 1));
    expect(await listProviders(db, alice)).toHaveLength(2);
    expect(await listProviders(db, bob)).toHaveLength(1);
  });
});

describe("profile and insights (F-05, F-06)", () => {
  it("AC-05.5 saves the setup step and only moves it forward (D-147)", async () => {
    const { advanceOnboarding, getProfile } = await import("@/lib/data/profile");
    const id = await user();
    await advanceOnboarding(db, id, "import");
    await advanceOnboarding(db, id, "import");
    expect((await getProfile(db, id))?.onboardingStep).toBe("import");
    await advanceOnboarding(db, id, "payors");
    // Saving an earlier step again (contact, accounts) never sends the user back.
    await advanceOnboarding(db, id, "accounts");
    await advanceOnboarding(db, id, "import");
    expect((await getProfile(db, id))?.onboardingStep).toBe("payors");
    await advanceOnboarding(db, id, "done");
    expect((await getProfile(db, id))?.onboardingStep).toBe("done");
  });

  it("AC-06.3 stores the confirmed insight, and a re-run replaces it", async () => {
    const { saveInsight, getInsight } = await import("@/lib/data/assistant");
    const id = await user();
    await saveInsight(db, id, {
      family: ["Partner"],
      hobbies: ["Cycling"],
      routines: { weekday: [], weekend: [] },
      transcript: "t1",
    });
    await saveInsight(db, id, {
      family: ["Partner", "Two kids"],
      hobbies: [],
      routines: { weekday: ["Train"], weekend: [] },
      transcript: "t2",
    });
    const insight = await getInsight(db, id);
    expect(insight).toMatchObject({ family: ["Partner", "Two kids"], hobbies: [], transcript: "t2" });
    expect(insight?.routines.weekday).toEqual(["Train"]);
  });
});

describe("AI spend meter (D-069)", () => {
  it("adds concurrent costs atomically into one app-wide row", async () => {
    const { addToAppCounter, getAppCounter } = await import("@/lib/data/usage");
    const key = `ai_spend:test-${randomUUID()}`;
    await Promise.all([0.001, 0.002, 0.003].map((amount) => addToAppCounter(db, key, amount)));
    expect(await getAppCounter(db, key)).toBeCloseTo(0.006, 6);
    await db.execute(sql`delete from usage_counter where key = ${key}`);
  });
});

describe("account deletion (F-08)", () => {
  it("AC-08.4 every table that references a user deletes its rows with the user", async () => {
    const result = await db.execute<{ child: string; on_delete: string }>(
      sql`select conrelid::regclass::text as child, confdeltype as on_delete from pg_constraint
          where contype = 'f' and confrelid = 'neon_auth."user"'::regclass`,
    );
    expect(result.rows.length).toBeGreaterThan(0);
    for (const row of result.rows)
      expect({ table: row.child, onDelete: row.on_delete }).toEqual({ table: row.child, onDelete: "c" });
  });

  it("AC-08.4 deleting the user removes the profile, insights, chat, providers, logs and counters", async () => {
    const { deleteUserAndData } = await import("@/lib/data/account");
    const { saveInsight, saveChat } = await import("@/lib/data/assistant");
    const { saveFavoriteSuggestions } = await import("@/lib/data/providers");
    const { writeAgentLog } = await import("@/lib/data/usage");
    const { usageCounter } = await import("@/db/schema");
    const { startChat } = await import("@/lib/domain/assistant");
    const id = await user();
    await saveInsight(db, id, {
      family: ["x"],
      hobbies: [],
      routines: { weekday: [], weekend: [] },
      transcript: "t",
    });
    await saveChat(db, id, startChat(), null);
    await saveFavoriteSuggestions(db, id, mockSuggestionsNear(near).slice(0, 2));
    await writeAgentLog(db, {
      userId: id,
      agent: "profile-assistant",
      runId: "r",
      level: "info",
      message: "m",
    });
    await db.insert(usageCounter).values({ userId: id, key: "refresh:2027-01-05", value: 1 });

    expect(await deleteUserAndData(db, id)).toBe(true);
    for (const table of [
      "profile",
      "profile_insight",
      "assistant_chat",
      "provider",
      "agent_logs",
      "usage_counter",
    ])
      expect({ table, rows: await count(table, id) }).toEqual({ table, rows: 0 });
    const auth = await db.execute<{ n: number }>(
      sql`select (select count(*) from neon_auth."user" where id = ${id}) + (select count(*) from neon_auth.account where "userId" = ${id}) as n`,
    );
    expect(Number(auth.rows[0]?.n)).toBe(0);
    expect(await deleteUserAndData(db, id)).toBe(false);
  });
});
