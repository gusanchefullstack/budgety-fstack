"use server";

import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { getDb } from "@/lib/data/db";
import { advanceOnboarding } from "@/lib/data/profile";
import { captureServerEvent } from "@/lib/analytics/server";
import { nextSetupStep, setupPath, setupSteps, type SetupStep } from "@/lib/domain/onboarding";

// D-147 / AC-05.1: "Continue" (or "Skip") on a setup step saves the next step and opens it. Contact info has
// its own form action; the others only move on, since what they add is saved as it is added.
export async function continueSetupAction(formData: FormData): Promise<void> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const step = String(formData.get("step"));
  if (!(setupSteps as readonly string[]).includes(step) || step === "contact") redirect("/welcome");
  const next = nextSetupStep(step as SetupStep);
  await advanceOnboarding(getDb(), user.id, next);
  captureServerEvent(user.id, "onboarding_step_completed", {
    step: step as SetupStep,
    skipped: formData.get("skipped") === "1",
  });
  redirect(next === "done" ? "/dashboard" : setupPath(next));
}
