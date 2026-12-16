import Link from "next/link";
import type { ReactNode } from "react";
import { skipProvidersAction } from "@/actions/providers";
import { StepIndicator } from "@/components/onboarding/StepIndicator";
import { SuggestionList } from "@/components/providers/SuggestionList";
import { Button, buttonVariants } from "@/components/ui/button";
import { requireOnboardingPage } from "@/lib/auth/session";
import { suggestionsFor } from "@/lib/data/suggestions";
import { groupSuggestions } from "@/lib/domain/providers";

export const metadata = { title: "Providers · Budgety" };

// S-07 (AC-05.1, AC-07.1 – AC-07.3, AC-07.5). Suggestions are sample data until Places arrives in P9.
export default async function OnboardingProvidersPage(): Promise<ReactNode> {
  const { profile } = await requireOnboardingPage("providers");
  const suggestions = suggestionsFor(profile);
  return (
    <>
      <StepIndicator current="providers" />
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Providers near you</h1>
        <p className="text-sm text-muted-foreground">
          Pick the ones you use. They become your favorite providers, ready for budgets and offers.
        </p>
      </div>
      {suggestions ? (
        <SuggestionList groups={groupSuggestions(suggestions)} />
      ) : (
        <div className="flex flex-col gap-4 rounded-lg border border-dashed border-border p-6 text-center">
          <p data-testid="no-address-message">Add an address to get nearby suggestions</p>
          <div className="flex flex-col justify-center gap-2 sm:flex-row">
            <Link href="/onboarding/contact" className={buttonVariants({ variant: "default", size: "lg" })}>
              Add an address
            </Link>
            <form action={skipProvidersAction}>
              <Button type="submit" variant="outline" size="lg" className="w-full">
                Skip
              </Button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
