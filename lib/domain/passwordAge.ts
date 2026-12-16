export const PASSWORD_MAX_AGE_DAYS = 180;
const DAY_MS = 24 * 60 * 60 * 1000;

// A null date means the user has no password (Google-only) and is never asked to renew.
export function isPasswordExpired(passwordChangedAt: Date | null, now: Date): boolean {
  if (!passwordChangedAt) return false;
  return now.getTime() - passwordChangedAt.getTime() >= PASSWORD_MAX_AGE_DAYS * DAY_MS;
}
