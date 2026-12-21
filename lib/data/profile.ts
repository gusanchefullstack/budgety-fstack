import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { Database } from "@/lib/data/db";
import { profile, type Address, type Profile } from "@/db/schema";
import { stepsBefore, type OnboardingStep } from "@/lib/domain/onboarding";

export async function getProfile(db: Database, userId: string): Promise<Profile | null> {
  const rows = await db.select().from(profile).where(eq(profile.userId, userId)).limit(1);
  return rows[0] ?? null;
}

export async function hasPasswordAccount(db: Database, userId: string): Promise<boolean> {
  const result = await db.execute<{ found: boolean }>(
    sql`select exists(select 1 from neon_auth.account where "userId" = ${userId} and "providerId" = 'credential') as found`,
  );
  return result.rows[0]?.found === true;
}

type EnsureProfileInput = { userId: string; avatarUrl: string | null; passwordChangedAt: Date | null };
type EnsureProfileResult = { profile: Profile; created: boolean };

// Every sign-in path (email or Google) converges here, so a profile always exists for an authenticated user.
export async function ensureProfile(db: Database, input: EnsureProfileInput): Promise<EnsureProfileResult> {
  const inserted = await db
    .insert(profile)
    .values({ userId: input.userId, avatarUrl: input.avatarUrl, passwordChangedAt: input.passwordChangedAt })
    .onConflictDoNothing({ target: profile.userId })
    .returning();
  if (inserted[0]) return { profile: inserted[0], created: true };
  const existing = await getProfile(db, input.userId);
  if (!existing) throw new Error("[lib/data/profile] profile missing after upsert");
  return { profile: existing, created: false };
}

export async function markPasswordChanged(db: Database, userId: string, at: Date): Promise<void> {
  await db.update(profile).set({ passwordChangedAt: at }).where(eq(profile.userId, userId));
}

export async function findUserIdByResetToken(db: Database, token: string): Promise<string | null> {
  const result = await db.execute<{ value: string }>(
    sql`select value from neon_auth.verification where identifier = ${`reset-password:${token}`} and "expiresAt" > now() limit 1`,
  );
  return result.rows[0]?.value ?? null;
}

export type ContactInput = {
  firstName: string;
  lastName: string;
  phoneCc: string | null;
  phone: string | null;
  homeAddress: Address | null;
  jobAddress: Address | null;
  timezone: string;
};

export async function updateContact(db: Database, userId: string, input: ContactInput): Promise<void> {
  await db.update(profile).set(input).where(eq(profile.userId, userId));
}

// Onboarding only moves forward: saving an earlier step again never sends the user back (D-147).
export async function advanceOnboarding(db: Database, userId: string, to: OnboardingStep): Promise<void> {
  await db
    .update(profile)
    .set({ onboardingStep: to })
    .where(and(eq(profile.userId, userId), inArray(profile.onboardingStep, stepsBefore(to))));
}

export type SettingsInput = Partial<Pick<Profile, "alertsInApp" | "digestEmail" | "theme">>;

export async function updateSettings(db: Database, userId: string, input: SettingsInput): Promise<void> {
  await db.update(profile).set(input).where(eq(profile.userId, userId));
}

export async function setAvatar(db: Database, userId: string, avatarUrl: string | null): Promise<void> {
  await db.update(profile).set({ avatarUrl }).where(eq(profile.userId, userId));
}

// D-147: creating a budget at the last setup step finishes setup. Anyone earlier keeps their saved step.
export async function finishSetupWithBudget(db: Database, userId: string): Promise<boolean> {
  const rows = await db
    .update(profile)
    .set({ onboardingStep: "done" })
    .where(and(eq(profile.userId, userId), eq(profile.onboardingStep, "budget")))
    .returning({ userId: profile.userId });
  return rows.length > 0;
}
