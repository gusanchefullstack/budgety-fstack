import { Pool } from "@neondatabase/serverless";
import { config as loadEnv } from "dotenv";

loadEnv({ path: ".env.test.local", quiet: true });

let pool: Pool | undefined;

function getPool(): Pool {
  const url = process.env.DATABASE_URL_TEST;
  if (!url) throw new Error("[e2e/db] DATABASE_URL_TEST is required");
  pool ??= new Pool({ connectionString: url });
  return pool;
}

export async function query<Row extends Record<string, unknown>>(
  sql: string,
  params: unknown[] = [],
): Promise<Row[]> {
  const result = await getPool().query<Row>(sql, params);
  return result.rows;
}

export async function userIdByEmail(email: string): Promise<string> {
  const rows = await query<{ id: string }>(`select id from neon_auth."user" where email = $1`, [email]);
  const id = rows[0]?.id;
  if (!id) throw new Error(`[e2e/db] no user for ${email}`);
  return id;
}

export async function setOnboardingStep(email: string, step: "contact" | "done"): Promise<void> {
  await query(`update profile set onboarding_step = $2 where user_id = $1`, [
    await userIdByEmail(email),
    step,
  ]);
}

export async function backdatePassword(email: string, days: number): Promise<void> {
  await query(
    `update profile set password_changed_at = now() - make_interval(days => $2) where user_id = $1`,
    [await userIdByEmail(email), days],
  );
}

export type ResetToken = { token: string; lifetimeSeconds: number };

export async function latestResetToken(email: string): Promise<ResetToken | null> {
  const rows = await query<{ identifier: string; lifetime: number }>(
    `select identifier, extract(epoch from ("expiresAt" - "createdAt"))::int as lifetime
       from neon_auth.verification
      where value = $1 and identifier like 'reset-password:%'
      order by "createdAt" desc limit 1`,
    [await userIdByEmail(email)],
  );
  const row = rows[0];
  if (!row) return null;
  return { token: row.identifier.replace("reset-password:", ""), lifetimeSeconds: row.lifetime };
}

export type TestAddress = {
  street: string;
  city: string;
  zip: string;
  state: string;
  country: string;
  lat: number | null;
  lng: number | null;
};

export const NYC: TestAddress = {
  street: "20 W 34th St.",
  city: "New York",
  zip: "10001",
  state: "NY",
  country: "United States",
  lat: 40.7484,
  lng: -73.9857,
};

export async function setProfileStep(
  email: string,
  step: "contact" | "assistant" | "providers" | "done",
  home: TestAddress | null = null,
): Promise<string> {
  const id = await userIdByEmail(email);
  await query(
    `update profile set onboarding_step = $2, first_name = 'Test', last_name = 'User', timezone = 'America/New_York',
            home_address = $3 where user_id = $1`,
    [id, step, home ? JSON.stringify(home) : null],
  );
  return id;
}

export async function countRows(table: string, userId: string): Promise<number> {
  const rows = await query<{ n: number }>(`select count(*)::int as n from ${table} where user_id = $1`, [
    userId,
  ]);
  return rows[0]?.n ?? 0;
}
