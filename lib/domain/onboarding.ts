export const onboardingSteps = ["contact", "assistant", "providers", "done"] as const;
export type OnboardingStep = (typeof onboardingSteps)[number];

export function landingPath(step: OnboardingStep, returnTo: string | null): string {
  if (step !== "done") return `/onboarding/${step}`;
  return returnTo ?? "/dashboard";
}

// Pages ahead of the user's saved step send them back to it; earlier steps stay open for corrections (AC-05.5).
export function onboardingRedirect(
  saved: OnboardingStep,
  page: Exclude<OnboardingStep, "done">,
): string | null {
  if (saved === "done") return "/dashboard";
  return onboardingSteps.indexOf(page) > onboardingSteps.indexOf(saved) ? `/onboarding/${saved}` : null;
}
