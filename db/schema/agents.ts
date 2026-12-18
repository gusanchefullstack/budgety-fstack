import { index, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { authUser } from "@/db/schema/neonAuth";
import { bucket, budget, budgetItem } from "@/db/schema/budget";
import { transaction } from "@/db/schema/transaction";

export const analystAgentEnum = pgEnum("analyst_agent", ["analyzer", "forecast", "advisor"]);
export const agentTriggerEnum = pgEnum("agent_trigger", ["weekly", "on_demand"]);

// F-23 – F-25: one row per run; the pages show the latest per (budget, agent). `data` holds the code-computed
// figures plus the model's text keyed to them (AC-23.4).
export const agentResult = pgTable(
  "agent_result",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUser.id, { onDelete: "cascade" }),
    budgetId: uuid("budget_id")
      .notNull()
      .references(() => budget.id, { onDelete: "cascade" }),
    agent: analystAgentEnum("agent").notNull(),
    trigger: agentTriggerEnum("trigger").notNull(),
    // AC-23.3: hash of what the run read; a weekly run with the same fingerprint is skipped.
    fingerprint: text("fingerprint").notNull(),
    data: jsonb("data").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("agent_result_latest_idx").on(table.userId, table.budgetId, table.agent, table.createdAt.desc()),
  ],
);

export const batchStatusEnum = pgEnum("agent_batch_status", ["submitted", "collected", "failed"]);

// The weekly runs go out as one Message Batch per day and are collected by the next daily run (D-058).
// `items` maps each request's custom_id to what is needed to store its result.
export const agentBatch = pgTable("agent_batch", {
  id: text("id").primaryKey(),
  status: batchStatusEnum("status").notNull().default("submitted"),
  items: jsonb("items").notNull(),
  submittedAt: timestamp("submitted_at", { withTimezone: true }).notNull().defaultNow(),
  collectedAt: timestamp("collected_at", { withTimezone: true }),
});

export const alertKindEnum = pgEnum("alert_kind", ["warning", "needs_review", "offer"]);
export const alertLevelEnum = pgEnum("alert_level", ["info", "warning"]);

// F-28. `key` decides when a dismissed alert may come back (D-117): the same key stays dismissed.
export const alert = pgTable(
  "alert",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUser.id, { onDelete: "cascade" }),
    kind: alertKindEnum("kind").notNull(),
    key: text("key").notNull(),
    level: alertLevelEnum("level").notNull(),
    title: text("title").notNull(),
    body: text("body"),
    href: text("href").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    dismissedAt: timestamp("dismissed_at", { withTimezone: true }),
  },
  (table) => [uniqueIndex("alert_user_key_uq").on(table.userId, table.key)],
);

export const suggestionStatusEnum = pgEnum("suggestion_status", ["ready", "none", "skipped"]);

// AC-18.3 / D-113: AG-02's suggestion per Needs-review transaction. Deleting the item or bucket deletes it;
// changing a budget's items clears its suggestions in the data layer.
export const allocationSuggestion = pgTable(
  "allocation_suggestion",
  {
    transactionId: uuid("transaction_id")
      .primaryKey()
      .references(() => transaction.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUser.id, { onDelete: "cascade" }),
    budgetId: uuid("budget_id")
      .notNull()
      .references(() => budget.id, { onDelete: "cascade" }),
    status: suggestionStatusEnum("status").notNull(),
    itemId: uuid("item_id").references(() => budgetItem.id, { onDelete: "cascade" }),
    bucketId: uuid("bucket_id").references(() => bucket.id, { onDelete: "cascade" }),
    reason: text("reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("allocation_suggestion_budget_idx").on(table.budgetId)],
);

export type AgentResult = typeof agentResult.$inferSelect;
export type Alert = typeof alert.$inferSelect;
export type AllocationSuggestionRow = typeof allocationSuggestion.$inferSelect;
