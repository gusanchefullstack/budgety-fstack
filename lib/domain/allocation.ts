// F-18 allocation rule (D-012, AC-18.1, AC-18.2) and manual allocation (D-095). Pure: the data layer loads
// the budget covering the transaction's date (D-097) and applies the outcome.
import { bucketFor } from "./buckets";
import type { IsoDate } from "./dates";
import type { TransactionType } from "./transactions";

export type CandidateItem = {
  id: string;
  name: string;
  kind: "income" | "expense";
  payorId: string | null;
  providerId: string | null;
  buckets: { id: string; periodStart: IsoDate; periodEnd: IsoDate }[];
};

export type RuleInput = {
  type: TransactionType;
  date: IsoDate;
  payorId: string | null;
  providerId: string | null;
};

export type RuleOutcome =
  | { kind: "allocate"; itemId: string; itemName: string; bucketId: string }
  | { kind: "review"; reason: "no_item" | "many_items" | "no_bucket" }
  // No non-draft budget covers the date (AC-16.7), or a transfer (rule 8): nothing to allocate.
  | { kind: "none" };

// The items a transaction's payor or provider is linked to (an income matches income items only).
export function linkedItems(tx: RuleInput, items: CandidateItem[]): CandidateItem[] {
  if (tx.type === "income" && tx.payorId)
    return items.filter((item) => item.kind === "income" && item.payorId === tx.payorId);
  if (tx.type === "expense" && tx.providerId)
    return items.filter((item) => item.kind === "expense" && item.providerId === tx.providerId);
  return [];
}

// AC-18.1: exactly one linked item, and the date inside one of its buckets → allocate. Otherwise review.
export function applyRule(tx: RuleInput, budgetItems: CandidateItem[] | null): RuleOutcome {
  if (tx.type === "transfer" || budgetItems === null) return { kind: "none" };
  const linked = linkedItems(tx, budgetItems);
  if (linked.length === 0) return { kind: "review", reason: "no_item" };
  if (linked.length > 1) return { kind: "review", reason: "many_items" };
  const [item] = linked as [CandidateItem];
  const target = bucketFor(item.buckets, tx.date);
  if (!target) return { kind: "review", reason: "no_bucket" };
  return { kind: "allocate", itemId: item.id, itemName: item.name, bucketId: target.id };
}

// D-095: the user picks an item for a Needs-review transaction; the bucket follows from the date.
export function manualTarget(
  tx: RuleInput,
  item: CandidateItem,
): { bucketId: string } | { error: "kind" | "no_bucket" } {
  if (tx.type === "transfer" || item.kind !== tx.type) return { error: "kind" };
  const target = bucketFor(item.buckets, tx.date);
  return target ? { bucketId: target.id } : { error: "no_bucket" };
}
