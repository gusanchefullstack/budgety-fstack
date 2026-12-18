import { date, numeric, pgTable, primaryKey, text } from "drizzle-orm/pg-core";

// FX cache (D-027, D-060): one Frankfurter rate per pair and rate date, kept forever (global, not per user).
export const fxRate = pgTable(
  "fx_rate",
  {
    fromCcy: text("from_ccy").notNull(),
    toCcy: text("to_ccy").notNull(),
    date: date("date").notNull(),
    rate: numeric("rate", { precision: 20, scale: 10 }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.fromCcy, table.toCcy, table.date] })],
);
