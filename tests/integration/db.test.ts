import { sql } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

describe("P0 integration smoke", () => {
  it("connects to the Neon test branch", async () => {
    const { createDb } = await import("@/lib/data/db");
    const db = createDb(process.env.DATABASE_URL_TEST ?? "");
    const result = await db.execute<{ ok: number }>(sql`select 1 as ok`);
    expect(result.rows[0]?.ok).toBe(1);
  });
});
