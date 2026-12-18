import { pgSchema, text, uuid } from "drizzle-orm/pg-core";

// Managed by Neon Auth; declared only so app tables can reference users. drizzle.config.ts filters this schema out.
export const neonAuth = pgSchema("neon_auth");
export const authUser = neonAuth.table("user", {
  id: uuid("id").primaryKey(),
  email: text("email").notNull(),
});
