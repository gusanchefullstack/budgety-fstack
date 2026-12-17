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
