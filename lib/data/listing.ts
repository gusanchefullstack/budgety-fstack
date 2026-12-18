import "server-only";
import { asc, desc, ilike, or, sql, type AnyColumn, type SQL } from "drizzle-orm";
import { escapeLike, type SortDir } from "@/lib/domain/listQuery";

export type Page<Row> = { rows: Row[]; total: number; page: number };

// AC-12.1: case-insensitive "contains" over the given columns; % and _ typed by the user are literal.
export function textSearch(q: string, columns: AnyColumn[]): SQL | undefined {
  if (!q) return undefined;
  const pattern = `%${escapeLike(q)}%`;
  return or(...columns.map((column) => ilike(column, pattern)));
}

// AC-12.3: the sort key was already checked against the list's whitelist; the id keeps the order stable
// across pages when two rows tie.
export function orderFor(column: AnyColumn | SQL, dir: SortDir, id: AnyColumn): SQL[] {
  return dir === "asc" ? [asc(column), asc(id)] : [desc(column), desc(id)];
}

export function lowerOf(column: AnyColumn): SQL {
  return sql`lower(${column})`;
}
