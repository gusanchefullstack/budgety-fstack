import type { Address } from "@/db/schema/profile";

export const providerCategories = [
  "utilities",
  "healthcare",
  "groceries",
  "telecom",
  "housing",
  "transport",
  "entertainment",
  "education",
  "other",
] as const;
export type ProviderCategory = (typeof providerCategories)[number];

export const CATEGORY_LABELS: Record<ProviderCategory, string> = {
  utilities: "Utilities",
  healthcare: "Healthcare",
  groceries: "Supermarkets and groceries",
  telecom: "Telecom",
  housing: "Housing",
  transport: "Transport",
  entertainment: "Hobbies and leisure",
  education: "Education",
  other: "Other",
};

export const MAX_SUGGESTIONS_PER_CATEGORY = 10;

export type ProviderSuggestion = {
  placeId: string;
  name: string;
  category: ProviderCategory;
  address: Address;
  domain: string | null;
};

export type SuggestionGroup = { category: ProviderCategory; suggestions: ProviderSuggestion[] };

// AC-07.1: grouped by category, at most 10 each, in the category order above.
export function groupSuggestions(suggestions: ProviderSuggestion[]): SuggestionGroup[] {
  return providerCategories
    .map((category) => ({
      category,
      suggestions: suggestions
        .filter((suggestion) => suggestion.category === category)
        .slice(0, MAX_SUGGESTIONS_PER_CATEGORY),
    }))
    .filter((group) => group.suggestions.length > 0);
}

function normalize(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

// AC-07.5: the same name at the same address is the same provider.
export function isSameProvider(
  a: { name: string; address: Address | null },
  b: { name: string; address: Address | null },
): boolean {
  if (normalize(a.name) !== normalize(b.name)) return false;
  return (
    normalize(a.address?.street) === normalize(b.address?.street) &&
    normalize(a.address?.city) === normalize(b.address?.city)
  );
}

export function initialsOf(name: string): string {
  // Letters and digits only, so "T-Mobile" becomes "TM", not "T-".
  const words = name.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const letters = words.length > 1 ? `${words[0]![0]}${words[1]![0]}` : (words[0]?.slice(0, 2) ?? "?");
  return letters.toUpperCase();
}
