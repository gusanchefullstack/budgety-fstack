export const onboardingSteps = ["contact", "assistant", "providers", "done"] as const;
export type OnboardingStep = (typeof onboardingSteps)[number];

export function landingPath(step: OnboardingStep, returnTo: string | null): string {
  if (step !== "done") return `/onboarding/${step}`;
  return returnTo ?? "/dashboard";
}
