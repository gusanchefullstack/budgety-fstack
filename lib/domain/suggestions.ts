// AG-02 (F-18, AC-18.3, D-113): code ranks the items a Needs-review transaction could belong to; the model
// only picks one of those candidates by id (or none) and says why. Pure.
import { bucketFor } from "./buckets";
import type { IsoDate } from "./dates";

export const MAX_CANDIDATES = 15;
export const SUGGEST_BATCH = 20;
export const NO_CANDIDATE = "none";

export type ReviewTransaction = {
  id: string;
  type: "income" | "expense";
  date: IsoDate;
  amount: string;
  currency: string;
  description: string;
  payorId: string | null;
  providerId: string | null;
  counterparty: string | null;
};

export type SuggestItem = {
  id: string;
  name: string;
  category: string;
  kind: "income" | "expense";
  amount: string;
  frequency: string;
  payorId: string | null;
  providerId: string | null;
  buckets: { id: string; periodStart: IsoDate; periodEnd: IsoDate }[];
};

// How often this counterparty's money went to an item of this name before (any budget), keyed
// `${counterpartyId}|${lowercased item name}`.
export type AllocationHistory = Map<string, number>;
export const historyKey = (counterpartyId: string, itemName: string) =>
  `${counterpartyId}|${itemName.trim().toLowerCase()}`;

export type Candidate = {
  id: string; // c1, c2… within one transaction
  itemId: string;
  bucketId: string;
  category: string;
  item: string;
  planned: string;
  frequency: string;
  sameCounterparty: boolean;
  pastMatches: number;
  score: number;
};

// Same kind, a bucket covering the date (so Approve can place it), then: linked counterparty, history,
// amount closeness (only when the currencies match).
export function rankCandidates(
  tx: ReviewTransaction,
  items: SuggestItem[],
  history: AllocationHistory,
  baseCurrency: string,
): Candidate[] {
  const counterpartyId = tx.type === "income" ? tx.payorId : tx.providerId;
  const scored = items.flatMap((item) => {
    if (item.kind !== tx.type) return [];
    const target = bucketFor(item.buckets, tx.date);
    if (!target) return [];
    const linked = counterpartyId !== null && (item.payorId ?? item.providerId) === counterpartyId;
    const past = counterpartyId ? (history.get(historyKey(counterpartyId, item.name)) ?? 0) : 0;
    const planned = Number(item.amount);
    const closeness =
      tx.currency === baseCurrency && planned > 0
        ? Math.max(0, 10 - (10 * Math.abs(Number(tx.amount) - planned)) / planned)
        : 0;
    const score = (linked ? 100 : 0) + 10 * Math.min(past, 5) + closeness;
    return [{ item, bucketId: target.id, linked, past, score }];
  });
  return scored
    .sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name))
    .slice(0, MAX_CANDIDATES)
    .map((s, i) => ({
      id: `c${i + 1}`,
      itemId: s.item.id,
      bucketId: s.bucketId,
      category: s.item.category,
      item: s.item.name,
      planned: s.item.amount,
      frequency: s.item.frequency,
      sameCounterparty: s.linked,
      pastMatches: s.past,
      score: Math.round(s.score * 100) / 100,
    }));
}

// What the model sees for one transaction: no ids of ours, no account names.
export function suggestPromptRow(ref: string, tx: ReviewTransaction, candidates: Candidate[]) {
  return {
    id: ref,
    type: tx.type,
    date: tx.date,
    amount: tx.amount,
    currency: tx.currency,
    description: tx.description,
    counterparty: tx.counterparty,
    candidates: candidates.map(
      ({ id, category, item, planned, frequency, sameCounterparty, pastMatches }) => ({
        id,
        category,
        item,
        planned,
        frequency,
        sameCounterparty,
        pastMatches,
      }),
    ),
  };
}

export type SuggestText = { suggestions: { transaction: string; candidate: string; reason: string }[] };
export type SuggestOutcome =
  | { transactionId: string; status: "ready"; itemId: string; bucketId: string; reason: string }
  | { transactionId: string; status: "none" };

// AC-18.3: only a candidate we offered counts; anything else (or nothing) is "no suggestion".
export function mergeSuggestions(
  batch: { ref: string; transactionId: string; candidates: Candidate[] }[],
  text: SuggestText,
): SuggestOutcome[] {
  const picks = new Map(text.suggestions.map((s) => [s.transaction, s]));
  return batch.map(({ ref, transactionId, candidates }) => {
    const pick = picks.get(ref);
    const candidate = pick && candidates.find((c) => c.id === pick.candidate.trim().toLowerCase());
    if (!candidate || !pick) return { transactionId, status: "none" as const };
    return {
      transactionId,
      status: "ready" as const,
      itemId: candidate.itemId,
      bucketId: candidate.bucketId,
      reason: pick.reason.trim().slice(0, 300),
    };
  });
}
