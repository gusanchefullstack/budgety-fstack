const MAX_LENGTH = 512;

// Only same-origin relative paths are accepted so a crafted link can't redirect off-site after login.
export function safeReturnTo(value: string | null | undefined): string | null {
  if (!value || value.length > MAX_LENGTH) return null;
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return null;
  if (value.startsWith("/api/") || value === "/login" || value.startsWith("/login?")) return null;
  return value;
}
