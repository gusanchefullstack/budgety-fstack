import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Database } from "@/lib/data/db";
import { createAuthUser, deleteAuthUser } from "./support";

vi.mock("server-only", () => ({}));

let db: Database;
const created: string[] = [];

beforeAll(async () => {
  const { createDb } = await import("@/lib/data/db");
  db = createDb(process.env.DATABASE_URL_TEST ?? "");
});

afterAll(async () => {
  for (const id of created) await deleteAuthUser(db, id);
});

async function user(withPassword: boolean): Promise<string> {
  const id = await createAuthUser(db, withPassword);
  created.push(id);
  return id;
}

describe("profile data (lib/data/profile)", () => {
  it("ensureProfile creates one profile per user and is idempotent", async () => {
    const { ensureProfile } = await import("@/lib/data/profile");
    const id = await user(true);
    const first = await ensureProfile(db, { userId: id, avatarUrl: null, passwordChangedAt: new Date() });
    const second = await ensureProfile(db, { userId: id, avatarUrl: "ignored", passwordChangedAt: null });
    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    expect(second.profile.onboardingStep).toBe("contact");
    expect(second.profile.passwordChangedAt).not.toBeNull();
  });

  it("AC-04.7 distinguishes password users from Google-only users", async () => {
    const { hasPasswordAccount } = await import("@/lib/data/profile");
    expect(await hasPasswordAccount(db, await user(true))).toBe(true);
    expect(await hasPasswordAccount(db, await user(false))).toBe(false);
  });

  it("getProfile and markPasswordChanged only touch the given user", async () => {
    const { ensureProfile, getProfile, markPasswordChanged } = await import("@/lib/data/profile");
    const a = await user(true);
    const b = await user(true);
    const old = new Date("2026-01-01T00:00:00Z");
    await ensureProfile(db, { userId: a, avatarUrl: null, passwordChangedAt: old });
    await ensureProfile(db, { userId: b, avatarUrl: null, passwordChangedAt: old });
    const now = new Date("2026-12-01T00:00:00Z");
    await markPasswordChanged(db, a, now);
    expect((await getProfile(db, a))?.passwordChangedAt?.toISOString()).toBe(now.toISOString());
    expect((await getProfile(db, b))?.passwordChangedAt?.toISOString()).toBe(old.toISOString());
  });

  it("deleting the auth user cascades to the profile", async () => {
    const { ensureProfile, getProfile } = await import("@/lib/data/profile");
    const id = await createAuthUser(db, false);
    await ensureProfile(db, { userId: id, avatarUrl: null, passwordChangedAt: null });
    await deleteAuthUser(db, id);
    expect(await getProfile(db, id)).toBeNull();
  });
});

describe("P1 support tables", () => {
  it("usage_counter keeps one app-wide row per key (user_id null) and increments atomically", async () => {
    const key = `test:${Date.now()}`;
    for (let i = 0; i < 3; i += 1) {
      await db.execute(
        sql`insert into usage_counter (user_id, key, value) values (null, ${key}, 1)
            on conflict (user_id, key) do update set value = usage_counter.value + excluded.value`,
      );
    }
    const rows = await db.execute<{ value: string }>(
      sql`select value from usage_counter where user_id is null and key = ${key}`,
    );
    expect(rows.rows.map((row) => Number(row.value))).toEqual([3]);
    await db.execute(sql`delete from usage_counter where key = ${key}`);
  });

  it("agent_logs and job_run accept rows and cascade with the user", async () => {
    const id = await createAuthUser(db, false);
    await db.execute(
      sql`insert into agent_logs (user_id, agent, run_id, level, message) values (${id}, 'AG-08', 'r1', 'error', 'boom')`,
    );
    await db.execute(
      sql`insert into job_run (job, run_date, user_id) values ('weekly', current_date, ${id})`,
    );
    await deleteAuthUser(db, id);
    const left = await db.execute<{ n: number }>(
      sql`select (select count(*) from agent_logs where user_id = ${id}) + (select count(*) from job_run where user_id = ${id}) as n`,
    );
    expect(Number(left.rows[0]?.n)).toBe(0);
  });
});
