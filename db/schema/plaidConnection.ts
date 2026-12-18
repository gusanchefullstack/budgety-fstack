import { jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { authUser } from "@/db/schema/neonAuth";

export type LinkedAccount = {
  plaidAccountId: string;
  name: string;
  mask: string | null;
  kind: "checking" | "savings" | "credit" | "other";
};

// F-20 (architecture § 4): one linked Plaid item. The access token is AES-256-GCM encrypted with ENCRYPTION_KEY
// (D-068) and decrypted only in the Plaid adapter. `cursor` is the /transactions/sync position; null until the
// first sync succeeds. The item is revoked at Plaid before the row goes (disconnect or account deletion).
export const plaidConnection = pgTable(
  "plaid_connection",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUser.id, { onDelete: "cascade" }),
    itemId: text("item_id").notNull(),
    accessTokenEnc: text("access_token_enc").notNull(),
    institution: text("institution").notNull(),
    // What the star on S-20 shows; no balances.
    accounts: jsonb("accounts").$type<LinkedAccount[]>().notNull().default([]),
    cursor: text("cursor"),
    lastSyncAt: timestamp("last_sync_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("plaid_connection_item_uq").on(table.itemId)],
);
export type PlaidConnection = typeof plaidConnection.$inferSelect;
