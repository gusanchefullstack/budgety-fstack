import { index, numeric, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { authUser } from "@/db/schema/neonAuth";
import { accountSources, accountTypes } from "@/lib/domain/entities";

export const accountTypeEnum = pgEnum("account_type", accountTypes);
export const accountSourceEnum = pgEnum("account_source", accountSources);

// F-09. Deleting is blocked while transactions reference the account (transaction FK); archive instead.
export const account = pgTable(
  "account",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUser.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    institution: text("institution").notNull(),
    type: accountTypeEnum("type").notNull(),
    currency: text("currency").notNull(),
    balance: numeric("balance", { precision: 20, scale: 4 }).notNull(),
    country: text("country"),
    // D-084: optional institution website for the brand icon; without it the icon is looked up by name.
    domain: text("domain"),
    source: accountSourceEnum("source").notNull().default("manual"),
    plaidAccountId: text("plaid_account_id"),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("account_user_idx").on(table.userId)],
);

export type Account = typeof account.$inferSelect;
