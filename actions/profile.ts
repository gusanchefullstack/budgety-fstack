"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { auth } from "@/lib/auth/server";
import { getSessionUser } from "@/lib/auth/session";
import { getDb } from "@/lib/data/db";
import {
  advanceOnboarding,
  getProfile,
  markPasswordChanged,
  setAvatar,
  updateContact,
} from "@/lib/data/profile";
import { captureServerEvent } from "@/lib/analytics/server";
import { geocodeAddress, reverseGeocode, timezoneAt } from "@/lib/integrations/maps";
import { blobEnv, deletePathname, putPrivate } from "@/lib/integrations/blob";
import { emptyAddress, isAddressEmpty, isValidTimezone } from "@/lib/domain/address";
import { AUTH_MESSAGES, authErrorMessage } from "@/lib/domain/authErrors";
import { BLOB_AVATAR_PREFIX, avatarPathname, validateAvatar } from "@/lib/domain/avatar";
import { landingPath } from "@/lib/domain/onboarding";
import { passwordSchema } from "@/lib/domain/password";
import { validatePhone } from "@/lib/domain/phone";
import type { Address } from "@/db/schema";

const REQUIRED = "Required";

export type ContactField = "firstName" | "lastName" | "timezone" | "phone";
export type ContactValues = { firstName: string; lastName: string; phoneCc: string; phone: string };
export type ContactState = {
  fieldErrors?: Partial<Record<ContactField, string[]>>;
  values?: ContactValues;
  message?: string;
  success?: boolean;
};

async function requireUserId(): Promise<string> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return user.id;
}

function text(formData: FormData, name: string, max = 200): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function coordinate(formData: FormData, name: string, limit: number): number | null {
  const raw = text(formData, name, 30);
  if (raw === "") return null;
  const value = Number(raw);
  return Number.isFinite(value) && Math.abs(value) <= limit ? value : null;
}

function addressFrom(formData: FormData, prefix: "home" | "job"): Address | null {
  const address: Address = {
    street: text(formData, `${prefix}.street`),
    city: text(formData, `${prefix}.city`, 100),
    zip: text(formData, `${prefix}.zip`, 20),
    state: text(formData, `${prefix}.state`, 100),
    country: text(formData, `${prefix}.country`, 100),
    lat: coordinate(formData, `${prefix}.lat`, 90),
    lng: coordinate(formData, `${prefix}.lng`, 180),
  };
  return isAddressEmpty(address) ? null : address;
}

// S-05 and S-25 (AC-05.2, AC-05.6, AC-08.1).
export async function saveContactAction(_prev: ContactState, formData: FormData): Promise<ContactState> {
  const userId = await requireUserId();
  const flow = text(formData, "flow") === "onboarding" ? "onboarding" : "profile";
  const firstName = text(formData, "firstName", 80);
  const lastName = text(formData, "lastName", 80);
  const timezone = text(formData, "timezone", 80);
  const phoneCc = text(formData, "phoneCc", 4);
  const phone = text(formData, "phone", 30);

  const fieldErrors: ContactState["fieldErrors"] = {};
  if (!firstName) fieldErrors.firstName = [REQUIRED];
  if (!lastName) fieldErrors.lastName = [REQUIRED];
  if (!timezone) fieldErrors.timezone = [REQUIRED];
  else if (!isValidTimezone(timezone)) fieldErrors.timezone = ["Choose a timezone from the list"];
  const phoneError = validatePhone(phoneCc, phone);
  if (phoneError) fieldErrors.phone = [phoneError];
  const values = { firstName, lastName, phoneCc, phone };
  if (Object.keys(fieldErrors).length > 0) return { fieldErrors, values };

  const db = getDb();
  await updateContact(db, userId, {
    firstName,
    lastName,
    timezone,
    phoneCc: phone ? phoneCc : null,
    phone: phone || null,
    homeAddress: addressFrom(formData, "home"),
    jobAddress: addressFrom(formData, "job"),
  });

  if (flow === "onboarding") {
    await advanceOnboarding(db, userId, "contact", "assistant");
    captureServerEvent(userId, "onboarding_step_completed", { step: "contact" });
    // Someone who came back to fix their contact info continues from their saved step.
    redirect(landingPath((await getProfile(db, userId))?.onboardingStep ?? "assistant", null));
  }
  revalidatePath("/", "layout");
  return { success: true, message: "Profile saved", values };
}

export type LocationResult = { address: Address | null; timezone: string | null; error?: string };

const pointSchema = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });

// AC-05.3 / AC-05.4: a dropped pin fills the address; a home address also suggests the timezone.
export async function lookupPinAction(
  lat: number,
  lng: number,
  withTimezone: boolean,
): Promise<LocationResult> {
  await requireUserId();
  const point = pointSchema.safeParse({ lat, lng });
  if (!point.success) return { address: null, timezone: null, error: "That point is outside the map" };
  try {
    const address = await reverseGeocode(point.data.lat, point.data.lng);
    if (!address) return { address: null, timezone: null, error: "No address found at that point" };
    const timezone = withTimezone ? await timezoneAt(point.data.lat, point.data.lng, new Date()) : null;
    return { address, timezone };
  } catch (error) {
    console.error("[actions/lookupPinAction]", error instanceof Error ? error.message : error);
    return {
      address: null,
      timezone: null,
      error: "Address lookup is unavailable. Type the address instead.",
    };
  }
}

export async function lookupAddressAction(input: Address, withTimezone: boolean): Promise<LocationResult> {
  await requireUserId();
  const address = { ...emptyAddress, ...input, lat: null, lng: null };
  try {
    const located = await geocodeAddress(address);
    if (!located || located.lat === null || located.lng === null)
      return { address: null, timezone: null, error: "We couldn't find that address" };
    const timezone = withTimezone ? await timezoneAt(located.lat, located.lng, new Date()) : null;
    return { address: located, timezone };
  } catch (error) {
    console.error("[actions/lookupAddressAction]", error instanceof Error ? error.message : error);
    return {
      address: null,
      timezone: null,
      error: "Address lookup is unavailable. Type the address instead.",
    };
  }
}

export type AvatarState = { error?: string; success?: boolean };

export async function uploadAvatarAction(_prev: AvatarState, formData: FormData): Promise<AvatarState> {
  const userId = await requireUserId();
  const file = formData.get("avatar");
  if (!(file instanceof File)) return { error: "Choose an image first" };
  const invalid = validateAvatar(file.type, file.size);
  if (invalid) return { error: invalid };

  const db = getDb();
  const previous = (await getProfile(db, userId))?.avatarUrl ?? null;
  const pathname = avatarPathname(blobEnv(), userId, randomUUID(), file.type);
  try {
    await putPrivate(pathname, file, file.type);
  } catch (error) {
    console.error("[actions/uploadAvatarAction]", error instanceof Error ? error.message : error);
    return { error: "The upload failed. Try again." };
  }
  await setAvatar(db, userId, `${BLOB_AVATAR_PREFIX}${pathname}`);
  if (previous?.startsWith(BLOB_AVATAR_PREFIX))
    await deletePathname(previous.slice(BLOB_AVATAR_PREFIX.length)).catch(() => undefined);
  revalidatePath("/", "layout");
  return { success: true };
}

export type PasswordState = {
  message?: string;
  success?: boolean;
  fieldErrors?: Partial<Record<"currentPassword" | "password", string[]>>;
};

// AC-08.1: password users can change their password from S-25.
export async function changePasswordAction(_prev: PasswordState, formData: FormData): Promise<PasswordState> {
  const userId = await requireUserId();
  const currentPassword = String(formData.get("currentPassword") ?? "");
  const password = String(formData.get("password") ?? "");
  if (!currentPassword) return { fieldErrors: { currentPassword: [REQUIRED] } };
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
  await markPasswordChanged(getDb(), userId, new Date());
  return { success: true, message: "Password changed" };
}
