import type { ReactNode } from "react";
import { saveFavoritesAction, skipProvidersAction } from "@/actions/providers";
import { SubmitButton } from "@/components/auth/SubmitButton";
import { ProviderIcon } from "@/components/providers/ProviderIcon";
import { Button } from "@/components/ui/button";
import { formatAddress } from "@/lib/domain/address";
import { CATEGORY_LABELS, type SuggestionGroup } from "@/lib/domain/providers";

// S-07 (AC-07.1, AC-07.2): pick favorites from nearby suggestions, grouped by category.
export function SuggestionList({ groups }: { groups: SuggestionGroup[] }): ReactNode {
  return (
    <form action={saveFavoritesAction} className="flex flex-col gap-6">
      {/* Google requires attribution when Places results are shown without a Google map. */}
      <p className="text-xs text-muted-foreground" data-testid="places-attribution">
        Suggestions from Google Maps
      </p>
      {groups.map((group) => (
        <section
          key={group.category}
          aria-labelledby={`group-${group.category}`}
          className="flex flex-col gap-2"
        >
          <h2 id={`group-${group.category}`} className="text-base font-semibold">
            {CATEGORY_LABELS[group.category]}
          </h2>
          <ul className="flex flex-col gap-2" data-testid={`suggestions-${group.category}`}>
            {group.suggestions.map((suggestion) => (
              <li key={suggestion.placeId}>
                <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-border p-3 has-checked:border-primary has-checked:bg-accent">
                  <input
                    type="checkbox"
                    name="placeId"
                    value={suggestion.placeId}
                    className="size-4 shrink-0 accent-primary"
                  />
                  <ProviderIcon name={suggestion.name} domain={suggestion.domain} />
                  <span className="flex min-w-0 flex-col">
                    <span className="font-medium">{suggestion.name}</span>
                    <span className="truncate text-sm text-muted-foreground">
                      {formatAddress(suggestion.address)}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <div className="flex flex-col gap-2 sm:flex-row-reverse">
        <div className="sm:w-48">
          <SubmitButton pendingLabel="Saving…">Save favorites</SubmitButton>
        </div>
        <Button
          type="submit"
          formAction={skipProvidersAction}
          variant="outline"
          size="lg"
          className="sm:w-48"
        >
          Skip
        </Button>
      </div>
    </form>
  );
}
