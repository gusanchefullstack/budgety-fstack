// Postgres error 23503: a foreign key blocked the write (e.g. deleting an entity that transactions use,
// or creating a row for a user who no longer exists). Drizzle wraps the driver error in `cause`.
export function isForeignKeyViolation(error: unknown): boolean {
  const cause = error instanceof Error && "cause" in error ? error.cause : error;
  return typeof cause === "object" && cause !== null && "code" in cause && cause.code === "23503";
}

// Postgres error 23P01: an EXCLUDE constraint refused the write (budget_no_overlap, AC-13.5).
export function isExclusionViolation(error: unknown): boolean {
  const cause = error instanceof Error && "cause" in error ? error.cause : error;
  return typeof cause === "object" && cause !== null && "code" in cause && cause.code === "23P01";
}
