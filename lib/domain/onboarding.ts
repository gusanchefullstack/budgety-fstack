// D-147: first-login setup. Values stored in the `onboarding_step` enum; "assistant" is a retired step
// (before D-147 the Profile Assistant chat ran here) and is treated as "import".
export const onboardingSteps = [
  "contact",
  "assistant",
  "providers",
  "done",
  "import",
  "accounts",
  "payors",
  "budget",
] as const;
export type OnboardingStep = (typeof onboardingSteps)[number];

// The setup in order: contact info, then a statement import (or skip), then accounts, payors, providers
// and the first budget (AC-05.1).
export const setupSteps = ["contact", "import", "accounts", "payors", "providers", "budget"] as const;
export type SetupStep = (typeof setupSteps)[number];

export const setupLabels: Record<SetupStep, string> = {
  contact: "Contact info",
  import: "Import",
  accounts: "Accounts",
  payors: "Payors",
  providers: "Providers",
  budget: "Budget",
};

function position(step: OnboardingStep): number {
  if (step === "done") return setupSteps.length;
  if (step === "assistant") return setupSteps.indexOf("import");
  return setupSteps.indexOf(step);
}

export function currentSetupStep(step: OnboardingStep): SetupStep | null {
  return step === "done" ? null : setupSteps[position(step)]!;
}

export function setupPath(step: SetupStep): string {
  return `/onboarding/${step}`;
}

export function landingPath(step: OnboardingStep, returnTo: string | null): string {
  const current = currentSetupStep(step);
  if (current) return setupPath(current);
  return returnTo ?? "/dashboard";
}

// Pages ahead of the user's saved step send them back to it; earlier steps stay open for corrections (AC-05.5).
export function onboardingRedirect(saved: OnboardingStep, page: SetupStep): string | null {
  if (saved === "done") return "/dashboard";
  return position(page) > position(saved) ? setupPath(currentSetupStep(saved)!) : null;
}

// The saved steps that moving to `to` may replace: only earlier ones, so setup never goes backwards.
export function stepsBefore(to: OnboardingStep): OnboardingStep[] {
  return onboardingSteps.filter((s) => position(s) < position(to));
}

export function nextSetupStep(step: SetupStep): SetupStep | "done" {
  return setupSteps[setupSteps.indexOf(step) + 1] ?? "done";
}

export function isOnboarding(step: OnboardingStep): boolean {
  return step !== "done";
}

// Where an add form inside a setup step returns to: only the step pages, never an arbitrary URL.
export function setupReturn(value: FormDataEntryValue | null): string | null {
  return typeof value === "string" && /^\/onboarding\/(accounts|payors|providers)$/.test(value)
    ? value
    : null;
}
