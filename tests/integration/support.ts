import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import type { Database } from "@/lib/data/db";

// Integration fixtures insert minimal Neon Auth users on the ci branch so app tables can reference them.
export async function createAuthUser(db: Database, withPassword: boolean): Promise<string> {
  const id = randomUUID();
  await db.execute(
    sql`insert into neon_auth."user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
        values (${id}, 'it', ${`it-${id}@example.com`}, false, now(), now())`,
  );
  if (withPassword) {
    await db.execute(
      sql`insert into neon_auth.account (id, "accountId", "providerId", "userId", password, "createdAt", "updatedAt")
          values (${randomUUID()}, ${id}, 'credential', ${id}, 'not-a-real-hash', now(), now())`,
    );
  }
  return id;
}

export async function deleteAuthUser(db: Database, id: string): Promise<void> {
  await db.execute(sql`delete from neon_auth.account where "userId" = ${id}`);
  await db.execute(sql`delete from neon_auth."user" where id = ${id}`);
}
