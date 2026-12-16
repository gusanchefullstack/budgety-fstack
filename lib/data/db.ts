import "server-only";
import { Pool } from "@neondatabase/serverless";
import { drizzle, type NeonDatabase } from "drizzle-orm/neon-serverless";
import * as schema from "@/db/schema";

export type Database = NeonDatabase<typeof schema>;

export function createDb(connectionString: string): Database {
  return drizzle({ client: new Pool({ connectionString }), schema });
}

let cached: Database | undefined;

export function getDb(): Database {
  if (!cached) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("[lib/data/db] DATABASE_URL is not set");
    cached = createDb(url);
  }
  return cached;
}
