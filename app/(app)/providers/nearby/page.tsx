import Link from "next/link";
import type { ReactNode } from "react";
import { EntityPageHeader } from "@/components/entities/EntityPageHeader";
import { SuggestionList } from "@/components/providers/SuggestionList";
import { buttonVariants } from "@/components/ui/button";
import { requireAppUser } from "@/lib/auth/session";
import { getDb } from "@/lib/data/db";
import { suggestionsFor } from "@/lib/data/suggestions";
import { groupSuggestions } from "@/lib/domain/providers";

export const metadata = { title: "Providers near you · Budgety" };

// S-07 (AC-07.1 – AC-07.5): nearby suggestions from Google Places, cached for 30 days. Reached from
// Providers since first-login setup changed (D-147).
export default async function NearbyProvidersPage(): Promise<ReactNode> {
  const { profile } = await requireAppUser();
  const suggestions = await suggestionsFor(getDb(), profile);
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <EntityPageHeader backHref="/providers" backLabel="Providers" title="Providers near you" />
      <p className="-mt-3 text-sm text-muted-foreground">
        Pick the ones you use. They become favorite providers, ready for budgets and offers.
      </p>
      {suggestions && suggestions.length > 0 ? (
        <SuggestionList groups={groupSuggestions(suggestions)} />
      ) : suggestions ? (
        <p data-testid="no-suggestions-message" className="rounded-lg border border-dashed p-6 text-center">
          No suggestions found nearby right now.
        </p>
      ) : (
        <div className="flex flex-col items-center gap-4 rounded-lg border border-dashed p-6 text-center">
          <p data-testid="no-address-message">Add an address to get nearby suggestions</p>
          <Link href="/profile" className={buttonVariants({ variant: "default" })}>
            Add an address
          </Link>
        </div>
      )}
    </div>
  );
}
