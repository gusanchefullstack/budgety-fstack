import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";

// Why: migrations target the branch named by MIGRATION_DATABASE_URL (CI/prod), else the local dev branch.
config({ path: ".env.development.local" });
config({ path: ".env.local" });

const url =
  process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
if (!url) throw new Error("[drizzle.config] no database URL found");

export default defineConfig({
  schema: "./db/schema/index.ts",
  out: "./db/migrations",
  dialect: "postgresql",
  dbCredentials: { url },
  schemaFilter: ["public"],
  strict: true,
});
