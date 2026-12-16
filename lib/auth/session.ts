import "server-only";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/server";
import { getDb } from "@/lib/data/db";
import { ensureProfile, hasPasswordAccount } from "@/lib/data/profile";
import { captureServerEvent } from "@/lib/analytics/server";
import { isPasswordExpired } from "@/lib/domain/passwordAge";
import type { Profile } from "@/db/schema";

export type SessionUser = { id: string; email: string; name: string; image: string | null };
export type AppUser = { user: SessionUser; profile: Profile };

export async function getSessionUser(): Promise<SessionUser | null> {
  const { data } = await auth.getSession();
  if (!data?.user) return null;
  return { id: data.user.id, email: data.user.email, name: data.user.name, image: data.user.image ?? null };
}

// Google sign-ups never pass through the sign-up action, so the profile is created on the first authenticated request.
export async function loadAppUser(): Promise<AppUser | null> {
  const user = await getSessionUser();
  if (!user) return null;
  const db = getDb();
  const hasPassword = await hasPasswordAccount(db, user.id);
  const { profile, created } = await ensureProfile(db, {
    userId: user.id,
    avatarUrl: user.image,
    passwordChangedAt: hasPassword ? new Date() : null,
  });
  if (created && !hasPassword) captureServerEvent(user.id, "signed_up", { method: "google" });
  return { user, profile };
}

export async function requireAppUser(): Promise<AppUser> {
  const appUser = await loadAppUser();
  if (!appUser) redirect("/login");
  if (isPasswordExpired(appUser.profile.passwordChangedAt, new Date())) redirect("/account/new-password");
  return appUser;
}
