const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Route ids are checked before they reach SQL, so a malformed one is a plain 404, not a database error.
export function isUuid(value: string): boolean {
  return UUID.test(value);
}
