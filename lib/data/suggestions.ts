import "server-only";
import type { Profile } from "@/db/schema";
import { isAddressEmpty } from "@/lib/domain/address";
import type { ProviderSuggestion } from "@/lib/domain/providers";
import { mockSuggestionsNear } from "@/lib/mock/places";

// Suggestions come from the home address, or the job address when there is no home (AC-07.3: none without either).
export function suggestionsFor(profile: Profile): ProviderSuggestion[] | null {
  const near = !isAddressEmpty(profile.homeAddress) ? profile.homeAddress : profile.jobAddress;
  if (!near || isAddressEmpty(near)) return null;
  return mockSuggestionsNear(near);
}
