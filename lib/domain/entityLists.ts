import { accountTypes, isValidCurrency, payorCategories } from "@/lib/domain/entities";
import { oneOf, type ListSpec } from "@/lib/domain/listQuery";
import { providerCategories } from "@/lib/domain/providers";

// F-12 per list: allowed sort keys and filters (AC-12.2, AC-12.3). "status=archived" is the Archived view
// (AC-09.4, AC-10.4, AC-11.4); without it a list shows active rows only.
const status = oneOf(["archived"]);

export const accountListSpec = {
  sorts: ["name", "created", "balance"],
  defaultSort: "name",
  defaultDir: "asc",
  filters: { type: oneOf(accountTypes), currency: isValidCurrency, status },
} as const satisfies ListSpec;

export const payorListSpec = {
  sorts: ["name", "created"],
  defaultSort: "name",
  defaultDir: "asc",
  filters: { category: oneOf(payorCategories), currency: isValidCurrency, status },
} as const satisfies ListSpec;

export const providerListSpec = {
  sorts: ["name", "created"],
  defaultSort: "name",
  defaultDir: "asc",
  filters: { category: oneOf(providerCategories), favorite: oneOf(["1"]), status },
} as const satisfies ListSpec;

export type AccountListSpec = typeof accountListSpec;
export type PayorListSpec = typeof payorListSpec;
export type ProviderListSpec = typeof providerListSpec;
