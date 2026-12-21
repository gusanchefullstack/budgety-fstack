import { boolean, index, integer, jsonb, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { authUser } from "@/db/schema/neonAuth";

export const importSourceEnum = pgEnum("import_source", ["statement", "plaid"]);
export const importStatusEnum = pgEnum("import_status", ["extracting", "review", "done", "failed"]);
export const importRowKindEnum = pgEnum("import_row_kind", ["account", "transaction", "payor", "provider"]);

export type ImportCounts = {
  transactions?: number;
  duplicates?: number;
  tooOld?: number;
  unreadable?: number;
  partial?: boolean;
  imported?: number;
  skipped?: number;
  // D-144: rows imported as transfers (joined with a saved half, or with an account the user picked).
  transfers?: number;
  // A failed spreadsheet: which part couldn't be read, shown under the error (no file contents).
  detail?: string;
};

// F-19 (architecture § 4): one uploaded statement. The file itself is deleted right after it is read
// (AC-19.5); `blob_pathname` is cleared then, so a leftover one is an orphan for the sweep.
export const importJob = pgTable(
  "import_job",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUser.id, { onDelete: "cascade" }),
    source: importSourceEnum("source").notNull().default("statement"),
    fileName: text("file_name").notNull(),
    blobPathname: text("blob_pathname"),
    status: importStatusEnum("status").notNull().default("extracting"),
    counts: jsonb("counts").$type<ImportCounts>().notNull().default({}),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("import_job_user_created_idx").on(table.userId, table.createdAt)],
);

// Staging for the review (D-102); deleted when the import is confirmed or discarded.
export const importRow = pgTable(
  "import_row",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    importJobId: uuid("import_job_id")
      .notNull()
      .references(() => importJob.id, { onDelete: "cascade" }),
    kind: importRowKindEnum("kind").notNull(),
    position: integer("position").notNull().default(0),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    duplicate: boolean("duplicate").notNull().default(false),
    include: boolean("include").notNull().default(true),
  },
  (table) => [index("import_row_job_idx").on(table.importJobId, table.kind, table.position)],
);

export type ImportJob = typeof importJob.$inferSelect;
export type ImportRow = typeof importRow.$inferSelect;
