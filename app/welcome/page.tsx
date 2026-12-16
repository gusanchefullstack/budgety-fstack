import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { requireAppUser } from "@/lib/auth/session";
import { landingPath } from "@/lib/domain/onboarding";
import { safeReturnTo } from "@/lib/domain/returnTo";

// Landing for Google sign-in: new users go to onboarding, existing users to the dashboard (AC-04.4).
export default async function WelcomePage({ searchParams }: PageProps<"/welcome">): Promise<ReactNode> {
  const params = await searchParams;
  const { profile } = await requireAppUser();
  redirect(
    landingPath(
      profile.onboardingStep,
      safeReturnTo(typeof params.returnTo === "string" ? params.returnTo : null),
    ),
  );
}
