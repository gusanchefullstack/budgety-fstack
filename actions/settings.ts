"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth/session";
import { getDb } from "@/lib/data/db";
import { updateSettings } from "@/lib/data/profile";

const settingsSchema = z
  .object({
    alertsInApp: z.boolean(),
    digestEmail: z.boolean(),
    theme: z.enum(["system", "light", "dark"]),
  })
  .partial()
  .strict();

// AC-08.2: each toggle saves as soon as it changes.
export async function saveSettingAction(patch: unknown): Promise<{ ok: boolean }> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const parsed = settingsSchema.safeParse(patch);
  if (!parsed.success || Object.keys(parsed.data).length === 0) return { ok: false };
  await updateSettings(getDb(), user.id, parsed.data);
  revalidatePath("/settings");
  return { ok: true };
}
