import { index, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { authUser } from "@/db/schema/neonAuth";
import { payorCategories } from "@/lib/domain/entities";

export const payorCategoryEnum = pgEnum("payor_category", payorCategories);

// F-10. Same delete/archive rule as accounts.
export const payor = pgTable(
  "payor",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUser.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    category: payorCategoryEnum("category").notNull(),
    currency: text("currency").notNull(),
    country: text("country"),
    domain: text("domain"),
    // D-134: when AG-07's details were last settled (nothing found, or the user decided). Null = can be asked.
    detailsCheckedAt: timestamp("details_checked_at", { withTimezone: true }),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("payor_user_idx").on(table.userId)],
);

export type Payor = typeof payor.$inferSelect;
