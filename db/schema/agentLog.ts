import { index, integer, jsonb, numeric, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { authUser } from "@/db/schema/neonAuth";

export const logLevelEnum = pgEnum("log_level", ["info", "warn", "error"]);

export const agentLog = pgTable(
  "agent_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").references(() => authUser.id, { onDelete: "cascade" }),
    agent: text("agent").notNull(),
    runId: text("run_id").notNull(),
    level: logLevelEnum("level").notNull(),
    message: text("message").notNull(),
    inputSummary: jsonb("input_summary").$type<Record<string, string | number | boolean>>(),
    error: text("error"),
    tokensIn: integer("tokens_in").notNull().default(0),
    tokensOut: integer("tokens_out").notNull().default(0),
    costUsd: numeric("cost_usd", { precision: 12, scale: 6, mode: "number" }).notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("agent_logs_user_created_idx").on(table.userId, table.createdAt)],
);

export type NewAgentLog = typeof agentLog.$inferInsert;
