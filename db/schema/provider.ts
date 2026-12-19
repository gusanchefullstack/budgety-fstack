import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { authUser } from "@/db/schema/neonAuth";
import type { Address } from "@/db/schema/profile";
import { providerCategories } from "@/lib/domain/providers";

export const providerCategoryEnum = pgEnum("provider_category", providerCategories);

// Minimal P2 shape (spec P2: name, category, address, favorite); P3 adds the full CRUD on the same table.
export const provider = pgTable(
  "provider",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUser.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    category: providerCategoryEnum("category").notNull(),
    currency: text("currency"),
    country: text("country"),
    address: jsonb("address").$type<Address>(),
    domain: text("domain"),
    favorite: boolean("favorite").notNull().default(false),
    offerPageUrl: text("offer_page_url"),
    placeId: text("place_id"),
    // D-134: when AG-07's details were last settled (nothing found, or the user decided). Null = can be asked.
    detailsCheckedAt: timestamp("details_checked_at", { withTimezone: true }),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("provider_user_idx").on(table.userId),
    uniqueIndex("provider_user_name_place_uq").on(table.userId, sql`lower(${table.name})`, table.placeId),
  ],
);

export type Provider = typeof provider.$inferSelect;
