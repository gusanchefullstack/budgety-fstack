import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { authUser } from "@/db/schema/neonAuth";
import { payor } from "@/db/schema/payor";
import { provider } from "@/db/schema/provider";
import { budgetModes, budgetStatuses, categoryKinds, needsWantsSavings } from "@/lib/domain/budgets";
import { frequencies, intervalUnits } from "@/lib/domain/buckets";

export const budgetStatusEnum = pgEnum("budget_status", budgetStatuses);
export const budgetModeEnum = pgEnum("budget_mode", budgetModes);
export const categoryKindEnum = pgEnum("category_kind", categoryKinds);
export const needsWantsSavingsEnum = pgEnum("needs_wants_savings", needsWantsSavings);
export const frequencyEnum = pgEnum("item_frequency", frequencies);
export const intervalUnitEnum = pgEnum("interval_unit", intervalUnits);

// F-13. No two non-draft budgets of a user overlap: an EXCLUDE constraint (btree_gist) added by hand in
// migration 0003, since drizzle-kit can't express it. The length check matches latestEnd() (D-087):
// at most one year inclusive, with a Feb 29 start running to Feb 28.
export const budget = pgTable(
  "budget",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUser.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    baseCurrency: text("base_currency").notNull(),
    startDate: date("start_date").notNull(),
    endDate: date("end_date").notNull(),
    status: budgetStatusEnum("status").notNull().default("active"),
    mode: budgetModeEnum("mode").notNull().default("manual"),
    rationale: jsonb("rationale"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("budget_dates_order", sql`${table.endDate} >= ${table.startDate}`),
    check(
      "budget_at_most_one_year",
      sql`${table.endDate} <= greatest(
        (${table.startDate} + interval '1 year' - interval '1 day')::date,
        (${table.startDate} - interval '1 day' + interval '1 year')::date)`,
    ),
    index("budget_user_start_idx").on(table.userId, table.startDate.desc()),
  ],
);

// AC-13.6: one goal per budget; the savings target is required.
export const goal = pgTable(
  "goal",
  {
    budgetId: uuid("budget_id")
      .notNull()
      .references(() => budget.id, { onDelete: "cascade" }),
    savingsTarget: numeric("savings_target", { precision: 20, scale: 4 }).notNull(),
    minIncome: numeric("min_income", { precision: 20, scale: 4 }),
    maxExpense: numeric("max_expense", { precision: 20, scale: 4 }),
  },
  (table) => [
    primaryKey({ columns: [table.budgetId] }),
    check(
      "goal_amounts_non_negative",
      sql`${table.savingsTarget} >= 0
      and coalesce(${table.minIncome}, 0) >= 0 and coalesce(${table.maxExpense}, 0) >= 0`,
    ),
  ],
);

export const category = pgTable(
  "category",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    budgetId: uuid("budget_id")
      .notNull()
      .references(() => budget.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    kind: categoryKindEnum("kind").notNull(),
    needsWantsSavings: needsWantsSavingsEnum("needs_wants_savings"),
    // D-148: the monthly amount the user typed for the category, details included (null: not set, the
    // category is just its details, as in budgets made before the tree).
    monthlyAmount: numeric("monthly_amount", { precision: 20, scale: 4 }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("category_monthly_amount_non_negative", sql`coalesce(${table.monthlyAmount}, 0) >= 0`),
    check(
      "category_class_expense_only",
      sql`${table.kind} = 'expense' or ${table.needsWantsSavings} is null`,
    ),
    index("category_budget_idx").on(table.budgetId),
  ],
);

// Rule 3/4: an item's kind is its category's; its dates lie inside the budget (checked in C-04).
export const budgetItem = pgTable(
  "budget_item",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => category.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    frequency: frequencyEnum("frequency").notNull(),
    intervalN: integer("interval_n"),
    intervalUnit: intervalUnitEnum("interval_unit"),
    amount: numeric("amount", { precision: 20, scale: 4 }).notNull(),
    expectedDate: date("expected_date"),
    weekday: smallint("weekday"),
    dayOfMonth: smallint("day_of_month"),
    month: smallint("month"),
    startDate: date("start_date").notNull(),
    endDate: date("end_date").notNull(),
    payorId: uuid("payor_id").references(() => payor.id, { onDelete: "set null" }),
    providerId: uuid("provider_id").references(() => provider.id, { onDelete: "set null" }),
    // D-148: the category's own monthly line, the part of its amount not covered by its details. It may be
    // 0 (details use it all) and stays, so transactions of the category still have somewhere to go.
    isCategoryLine: boolean("is_category_line").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      "budget_item_amount_positive",
      sql`${table.amount} > 0 or (${table.isCategoryLine} and ${table.amount} = 0)`,
    ),
    check("budget_item_dates_order", sql`${table.endDate} >= ${table.startDate}`),
    check("budget_item_one_counterparty", sql`${table.payorId} is null or ${table.providerId} is null`),
    index("budget_item_category_idx").on(table.categoryId),
    uniqueIndex("budget_item_one_category_line_uq")
      .on(table.categoryId)
      .where(sql`${table.isCategoryLine}`),
  ],
);

// AC-13.13. Regenerated from its item (AC-13.14); real_* follow the allocated transactions.
export const bucket = pgTable(
  "bucket",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    itemId: uuid("item_id")
      .notNull()
      .references(() => budgetItem.id, { onDelete: "cascade" }),
    periodStart: date("period_start").notNull(),
    periodEnd: date("period_end").notNull(),
    expectedAmount: numeric("expected_amount", { precision: 20, scale: 4 }).notNull(),
    expectedDate: date("expected_date"),
    realAmount: numeric("real_amount", { precision: 20, scale: 4 }).notNull().default("0"),
    realDate: date("real_date"),
  },
  (table) => [uniqueIndex("bucket_item_period_uq").on(table.itemId, table.periodStart)],
);

export type Budget = typeof budget.$inferSelect;
export type Goal = typeof goal.$inferSelect;
export type Category = typeof category.$inferSelect;
export type BudgetItem = typeof budgetItem.$inferSelect;
export type Bucket = typeof bucket.$inferSelect;
