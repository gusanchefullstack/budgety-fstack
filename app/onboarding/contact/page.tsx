import Link from "next/link";
import type { ReactNode } from "react";
import { AuthCard } from "@/components/auth/AuthCard";
import { buttonVariants } from "@/components/ui/button";
import { requireAppUser } from "@/lib/auth/session";

// P1 placeholder for S-05; the contact form arrives in P2.
export default async function OnboardingContactPage(): Promise<ReactNode> {
  await requireAppUser();
  return (
    <AuthCard title="Tell us about you" description="Step 1 of 3 · Contact info">
      <p className="text-sm text-muted-foreground">
        Your profile form arrives in the next release. You can explore the app in the meantime.
      </p>
      <Link href="/dashboard" className={buttonVariants({ size: "lg" })}>
        Go to dashboard
      </Link>
    </AuthCard>
  );
}
