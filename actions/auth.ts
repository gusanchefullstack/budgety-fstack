"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { auth } from "@/lib/auth/server";
import { getDb } from "@/lib/data/db";
import { ensureProfile, findUserIdByResetToken, getProfile, markPasswordChanged } from "@/lib/data/profile";
import { captureServerEvent } from "@/lib/analytics/server";
import { getSessionUser } from "@/lib/auth/session";
import { AUTH_MESSAGES, authErrorMessage, classifyAuthError } from "@/lib/domain/authErrors";
import { landingPath } from "@/lib/domain/onboarding";
import { passwordSchema } from "@/lib/domain/password";
import { isPasswordExpired } from "@/lib/domain/passwordAge";
import { safeReturnTo } from "@/lib/domain/returnTo";

export type FormState = {
  message?: string;
  success?: boolean;
  fieldErrors?: Partial<Record<"email" | "password" | "currentPassword", string[]>>;
  email?: string;
};

const emailSchema = z.email("Enter a valid email address");

function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

export async function signUpAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = field(formData, "email").trim().toLowerCase();
  const password = field(formData, "password");
  const parsed = z.object({ email: emailSchema, password: passwordSchema }).safeParse({ email, password });
  if (!parsed.success) return { email, fieldErrors: z.flattenError(parsed.error).fieldErrors };

  const { data, error } = await auth.signUp.email({ email, password, name: email.split("@")[0] ?? email });
  if (error || !data?.user) {
    if (classifyAuthError(error) === "other")
      console.error("[actions/signUpAction]", error?.code ?? "no user returned");
    return { email, message: authErrorMessage(error, "signUp") };
  }

  await ensureProfile(getDb(), { userId: data.user.id, avatarUrl: null, passwordChangedAt: new Date() });
  captureServerEvent(data.user.id, "signed_up", { method: "email" });
  redirect(landingPath("contact", null));
}

export async function signInAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = field(formData, "email").trim().toLowerCase();
  const password = field(formData, "password");
  const returnTo = safeReturnTo(field(formData, "returnTo"));
  if (!email || !password) return { email, message: AUTH_MESSAGES.invalidCredentials };

  const { data, error } = await auth.signIn.email({ email, password });
  if (error || !data?.user) return { email, message: authErrorMessage(error, "signIn") };

  const db = getDb();
  const existing = await getProfile(db, data.user.id);
  const profile =
    existing ??
    (await ensureProfile(db, { userId: data.user.id, avatarUrl: null, passwordChangedAt: new Date() }))
      .profile;
  captureServerEvent(data.user.id, "logged_in", { method: "email" });
  if (isPasswordExpired(profile.passwordChangedAt, new Date())) redirect("/account/new-password");
  redirect(landingPath(profile.onboardingStep, returnTo));
}

async function requestOrigin(): Promise<string> {
  const headerList = await headers();
  const origin = headerList.get("origin");
  if (origin) return origin;
  const appUrl = process.env.APP_URL;
  if (!appUrl) throw new Error("[actions/requestOrigin] no Origin header and APP_URL is not set");
  return appUrl;
}

// The response never reveals whether the email has an account (AC-04.6).
export async function requestPasswordResetAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = field(formData, "email").trim().toLowerCase();
  const parsed = emailSchema.safeParse(email);
  if (!parsed.success) return { email, fieldErrors: { email: ["Enter a valid email address"] } };

  const { error } = await auth.requestPasswordReset({
    email,
    redirectTo: `${await requestOrigin()}/reset-password`,
  });
  if (error) console.error("[actions/requestPasswordResetAction]", error.code ?? "unknown");
  return { email, success: true, message: AUTH_MESSAGES.resetSent };
}

export async function resetPasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const token = field(formData, "token");
  const password = field(formData, "password");
  const parsed = passwordSchema.safeParse(password);
  if (!parsed.success)
    return { fieldErrors: { password: parsed.error.issues.map((issue) => issue.message) } };
  if (!token) return { message: AUTH_MESSAGES.invalidResetLink };

  const db = getDb();
  const userId = await findUserIdByResetToken(db, token);
  const { error } = await auth.resetPassword({ newPassword: password, token });
  if (error) return { message: authErrorMessage(error, "reset") };

  if (userId) await markPasswordChanged(db, userId, new Date());
  redirect("/login?reset=1");
}

export async function changeExpiredPasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const currentPassword = field(formData, "currentPassword");
  const password = field(formData, "password");
  const parsed = passwordSchema.safeParse(password);
  if (!parsed.success)
    return { fieldErrors: { password: parsed.error.issues.map((issue) => issue.message) } };
  if (password === currentPassword) return { fieldErrors: { password: [AUTH_MESSAGES.samePassword] } };

  const { error } = await auth.changePassword({
    currentPassword,
    newPassword: password,
    revokeOtherSessions: true,
  });
  if (error) return { message: authErrorMessage(error, "changePassword") };

  const db = getDb();
  await markPasswordChanged(db, user.id, new Date());
  const profile = await getProfile(db, user.id);
  redirect(landingPath(profile?.onboardingStep ?? "contact", null));
}

export async function signOutAction(): Promise<void> {
  const { error } = await auth.signOut();
  if (error) console.error("[actions/signOutAction]", error.code ?? "unknown");
  redirect("/");
}
