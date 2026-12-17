import { describe, expect, it } from "vitest";
import {
  MAX_SUGGESTIONS_PER_CATEGORY,
  groupSuggestions,
  initialsOf,
  isSameProvider,
} from "@/lib/domain/providers";
import type { ProviderSuggestion } from "@/lib/domain/providers";
import { emptyAddress } from "@/lib/domain/address";
import { mockSuggestionsNear } from "@/lib/mock/places";

const near = { ...emptyAddress, city: "New York", state: "NY", country: "United States" };

describe("provider suggestions (F-07)", () => {
  it("AC-07.1 groups suggestions by category with at most 10 per category", () => {
    const many: ProviderSuggestion[] = Array.from({ length: 14 }, (_, index) => ({
      placeId: `p${index}`,
      name: `Grocer ${index}`,
      category: "groceries",
      address: near,
      domain: null,
    }));
    const groups = groupSuggestions([...many, ...mockSuggestionsNear(near)]);
    for (const group of groups)
      expect(group.suggestions.length).toBeLessThanOrEqual(MAX_SUGGESTIONS_PER_CATEGORY);
    expect(groups.map((group) => group.category)).toEqual([
      "utilities",
      "healthcare",
      "groceries",
      "telecom",
      "entertainment",
    ]);
  });

  it("AC-07.1 sample suggestions each have a name and an address near the user", () => {
    for (const suggestion of mockSuggestionsNear(near)) {
      expect(suggestion.name).not.toBe("");
      expect(suggestion.address.street).not.toBe("");
      expect(suggestion.address.city).toBe("New York");
    }
  });

  it("AC-07.1 falls back to initials as the icon", () => {
    expect(initialsOf("Whole Foods Market")).toBe("WF");
    expect(initialsOf("Verizon")).toBe("VE");
    expect(initialsOf("T-Mobile")).toBe("TM");
  });

  it("AC-07.5 treats the same name at the same address as the same provider", () => {
    const a = { name: "Trader Joe's", address: { ...near, street: "675 6th Ave" } };
    expect(isSameProvider(a, { name: " trader joe's ", address: { ...near, street: "675  6th ave" } })).toBe(
      true,
    );
    expect(isSameProvider(a, { name: "Trader Joe's", address: { ...near, street: "142 E 14th St" } })).toBe(
      false,
    );
  });
});
