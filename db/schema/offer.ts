import { date, index, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { authUser } from "@/db/schema/neonAuth";
import { provider } from "@/db/schema/provider";

// F-26: an offer or opportunity found by AG-06 Offer Scout. One row per (user, link, title), so a weekly run
// that finds the same offer again doesn't repeat it. provider_id is null for opportunities from the profile.
export const offer = pgTable(
  "offer",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUser.id, { onDelete: "cascade" }),
    providerId: uuid("provider_id").references(() => provider.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    summary: text("summary").notNull(),
    url: text("url").notNull(),
    validUntil: date("valid_until"),
    foundAt: timestamp("found_at", { withTimezone: true }).notNull().defaultNow(),
    dismissedAt: timestamp("dismissed_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("offer_user_url_title_uq").on(table.userId, table.url, table.title),
    index("offer_user_found_idx").on(table.userId, table.foundAt),
  ],
);
