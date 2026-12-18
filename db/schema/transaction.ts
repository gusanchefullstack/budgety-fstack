import { sql } from "drizzle-orm";
import {
  check,
  date,
  index,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { authUser } from "@/db/schema/neonAuth";
import { account } from "@/db/schema/account";
import { payor } from "@/db/schema/payor";
import { provider } from "@/db/schema/provider";
import { bucket } from "@/db/schema/budget";

export const transactionTypeEnum = pgEnum("transaction_type", ["income", "expense", "transfer"]);
export const transactionSourceEnum = pgEnum("transaction_source", [
  "manual",
  "receipt",
  "statement",
  "plaid",
]);
export const transactionStatusEnum = pgEnum("transaction_status", ["pending", "confirmed", "allocated"]);

// D-083: created in P3 so an account, payor or provider with transactions can't be deleted (AC-09.3,
// AC-10.3, AC-11.3). P4 added bucket_id (D-089); P5 adds the allocation rules and the immutability trigger.
// The entity references use NO ACTION (checked at the end of the statement), not RESTRICT, so deleting
// a user still cascades through transactions and entities together (AC-08.4).
export const transaction = pgTable(
  "transaction",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUser.id, { onDelete: "cascade" }),
    type: transactionTypeEnum("type").notNull(),
    date: date("date").notNull(),
    amount: numeric("amount", { precision: 20, scale: 4 }).notNull(),
    currency: text("currency").notNull(),
    description: text("description").notNull().default(""),
    accountId: uuid("account_id")
      .notNull()
      .references(() => account.id, { onDelete: "no action" }),
    toAccountId: uuid("to_account_id").references(() => account.id, { onDelete: "no action" }),
    payorId: uuid("payor_id").references(() => payor.id, { onDelete: "no action" }),
    providerId: uuid("provider_id").references(() => provider.id, { onDelete: "no action" }),
    source: transactionSourceEnum("source").notNull().default("manual"),
    status: transactionStatusEnum("status").notNull().default("confirmed"),
    // D-089: P4 adds the bucket link. The data layer unallocates before buckets go; NO ACTION (not SET
    // NULL) because SET NULL would break the allocated ⇔ bucket check below.
    bucketId: uuid("bucket_id").references(() => bucket.id, { onDelete: "no action" }),
    fxRate: numeric("fx_rate", { precision: 20, scale: 10 }),
    baseAmount: numeric("base_amount", { precision: 20, scale: 4 }),
    reversalOfId: uuid("reversal_of_id").references((): AnyPgColumn => transaction.id, {
      onDelete: "no action",
    }),
    plaidTransactionId: text("plaid_transaction_id"),
    dedupeHash: text("dedupe_hash"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("transaction_amount_positive", sql`${table.amount} > 0`),
    // Rule 7: income has a payor and no provider; expense has a provider and no payor; transfer has a
    // second account and neither.
    check(
      "transaction_type_links",
      sql`(${table.type} = 'income' and ${table.providerId} is null and ${table.toAccountId} is null)
        or (${table.type} = 'expense' and ${table.payorId} is null and ${table.toAccountId} is null)
        or (${table.type} = 'transfer' and ${table.toAccountId} is not null and ${table.payorId} is null and ${table.providerId} is null)`,
    ),
    check(
      "transaction_allocated_has_bucket",
      sql`(${table.status} = 'allocated') = (${table.bucketId} is not null)`,
    ),
    index("transaction_bucket_idx").on(table.bucketId),
    index("transaction_user_date_idx").on(table.userId, table.date.desc()),
    index("transaction_user_status_idx").on(table.userId, table.status),
    uniqueIndex("transaction_reversal_uq").on(table.reversalOfId),
    uniqueIndex("transaction_plaid_uq").on(table.plaidTransactionId),
    uniqueIndex("transaction_account_dedupe_uq").on(table.accountId, table.dedupeHash),
    index("transaction_account_idx").on(table.accountId),
    index("transaction_payor_idx").on(table.payorId),
    index("transaction_provider_idx").on(table.providerId),
  ],
);

export type Transaction = typeof transaction.$inferSelect;
