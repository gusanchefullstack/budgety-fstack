"use server";

import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { getDb } from "@/lib/data/db";
import { advanceOnboarding, getProfile } from "@/lib/data/profile";
import { saveFavoriteSuggestions } from "@/lib/data/providers";
import { suggestionsFor } from "@/lib/data/suggestions";
import { captureServerEvent } from "@/lib/analytics/server";
import { offerScoutPort } from "@/lib/agents/offerScout";
import { discoverAfterFavoriting } from "@/lib/data/offers";

async function finishOnboarding(userId: string): Promise<never> {
  await advanceOnboarding(getDb(), userId, "providers", "done");
  captureServerEvent(userId, "onboarding_step_completed", { step: "providers" });
  redirect("/dashboard");
}

// AC-07.2: selections are looked up on the server by ID, so the client can't invent providers.
export async function saveFavoritesAction(formData: FormData): Promise<void> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const db = getDb();
  const profile = await getProfile(db, user.id);
  const available = profile ? ((await suggestionsFor(db, profile)) ?? []) : [];
  const chosen = new Set(formData.getAll("placeId").map(String));
  const selections = available.filter((suggestion) => chosen.has(suggestion.placeId));
  if (selections.length > 0) {
    await saveFavoriteSuggestions(db, user.id, selections);
    captureServerEvent(user.id, "entity_created", { type: "provider" });
    discoverAfterFavoriting(db, offerScoutPort(), user.id);
  }
  return finishOnboarding(user.id);
}

export async function skipProvidersAction(): Promise<void> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return finishOnboarding(user.id);
}
