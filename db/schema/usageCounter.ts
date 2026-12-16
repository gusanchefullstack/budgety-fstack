import { numeric, pgTable, text, unique, uuid } from "drizzle-orm/pg-core";
import { authUser } from "@/db/schema/neonAuth";

// A null user_id is an app-wide counter (e.g. monthly AI spend); NULLS NOT DISTINCT keeps one row per key.
export const usageCounter = pgTable(
  "usage_counter",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").references(() => authUser.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    value: numeric("value", { precision: 14, scale: 6, mode: "number" }).notNull().default(0),
  },
  (table) => [unique("usage_counter_user_key_uq").on(table.userId, table.key).nullsNotDistinct()],
);
