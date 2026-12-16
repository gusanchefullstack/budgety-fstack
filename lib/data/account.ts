import "server-only";
import { sql } from "drizzle-orm";
import type { Database } from "@/lib/data/db";

// AC-08.4: every app table references neon_auth.user with ON DELETE CASCADE (checked in the integration test),
// so deleting the auth user removes the profile, insights, providers, logs, counters and later all P3+ rows,
// plus the user's sessions and accounts, in one statement.
export async function deleteUserAndData(db: Database, userId: string): Promise<boolean> {
  const result = await db.execute(sql`delete from neon_auth."user" where id = ${userId}`);
  return (result.rowCount ?? 0) > 0;
}
