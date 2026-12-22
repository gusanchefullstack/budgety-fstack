import { redirect } from "next/navigation";

// D-147: the Profile Assistant left first-login setup; old links land on the import step.
export default function OnboardingAssistantPage(): never {
  redirect("/onboarding/import");
}
