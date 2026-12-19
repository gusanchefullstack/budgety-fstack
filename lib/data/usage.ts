import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { Database } from "@/lib/data/db";
import { agentLog, usageCounter, type NewAgentLog } from "@/db/schema";

// App-wide monthly AI spend (D-069): one row with user_id null per month key.
export async function getAppCounter(db: Database, key: string): Promise<number> {
  const rows = await db
    .select({ value: usageCounter.value })
    .from(usageCounter)
    .where(and(isNull(usageCounter.userId), eq(usageCounter.key, key)))
    .limit(1);
  return rows[0]?.value ?? 0;
}

export async function addToAppCounter(db: Database, key: string, amount: number): Promise<void> {
  await db
    .insert(usageCounter)
    .values({ userId: null, key, value: amount })
    .onConflictDoUpdate({
      target: [usageCounter.userId, usageCounter.key],
      set: { value: sql`${usageCounter.value} + ${amount}` },
    });
}

export async function writeAgentLog(db: Database, entry: NewAgentLog): Promise<void> {
  await db.insert(agentLog).values(entry);
}

// AC-23.2 / D-115: one statement both checks and takes a refresh, so two quick clicks can't both pass the
// 5th. Returns the count after this refresh, or null when the day's limit was already reached.
export async function takeDailyRefresh(
  db: Database,
  userId: string,
  day: string,
  limit: number,
): Promise<number | null> {
  return takeDailyUse(db, userId, `refresh:${day}`, limit);
}

// The same for any per-user daily allowance, by its own key.
export async function takeDailyUse(
  db: Database,
  userId: string,
  key: string,
  limit: number,
): Promise<number | null> {
  const rows = await db
    .insert(usageCounter)
    .values({ userId, key, value: 1 })
    .onConflictDoUpdate({
      target: [usageCounter.userId, usageCounter.key],
      set: { value: sql`${usageCounter.value} + 1` },
      setWhere: sql`${usageCounter.value} < ${limit}`,
    })
    .returning({ value: usageCounter.value });
  return rows[0]?.value ?? null;
}

export async function getUserCounter(db: Database, userId: string, key: string): Promise<number> {
  const rows = await db
    .select({ value: usageCounter.value })
    .from(usageCounter)
    .where(and(eq(usageCounter.userId, userId), eq(usageCounter.key, key)))
    .limit(1);
  return rows[0]?.value ?? 0;
}
