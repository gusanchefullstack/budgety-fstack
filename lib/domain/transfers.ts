import type { IsoDate } from "@/lib/domain/dates";

// PL-01 / D-144: transfers inside imported statements (D-107). A card payment shows up twice: as money out
// of checking and as money in on the card. The import review pairs a row with the other half when it is
// already saved, or suggests a transfer when the text reads like one.

// A card payment posts on the card a few days after it leaves checking.
export const TRANSFER_WINDOW_DAYS = 4;
// When the user picks the other account, its half is looked for further out (weekends, holidays): a saved
// half there is joined, or, if it can't be (allocated), the row is imported as usual so the money isn't
// taken out twice.
export const PICKED_WINDOW_DAYS = 10;

// Conservative on purpose: payments to people (Zelle, Venmo, PayPal…) are not moves between own accounts.
const TRANSFER_TEXT = [
  /\bpayment,? thank you\b/,
  /\bthank you for your payment\b/,
  /\bpayment received\b/,
  /\bauto ?pay(ment)?\b/,
  /\b(online|mobile|internet|electronic|epay|ach) (banking )?payment\b/,
  /\b(credit )?card payment\b/,
  /\b(online|mobile|internal|account|funds|savings|checking) transfer\b/,
  /\btransfer (to|from) (sav|chk|check|checking|savings|account|acct)/,
  /\bxfer\b/,
];
const PEOPLE_APPS = /\b(zelle|venmo|paypal|cash ?app|wise|western union|remitly)\b/;

export function looksLikeTransfer(description: string): boolean {
  const text = description.toLowerCase().replace(/\s+/g, " ");
  if (PEOPLE_APPS.test(text)) return false;
  return TRANSFER_TEXT.some((pattern) => pattern.test(text));
}

export type PairRow = { id: string; date: IsoDate; cents: number };

const DAY = 86_400_000;
const daysBetween = (a: IsoDate, b: IsoDate) => Math.round(Math.abs(Date.parse(a) - Date.parse(b)) / DAY);

// One-to-one pairing of statement rows with saved transactions within the window, closest dates first.
// `mirror`: the saved side moves the money the other way (the other half of a transfer); otherwise it moves
// it the same way (a transfer already recorded on this account). Signed cents are each side's own view.
export function pairUp<C extends PairRow>(
  rows: PairRow[],
  saved: C[],
  mirror: boolean,
  windowDays = TRANSFER_WINDOW_DAYS,
): Map<string, C> {
  const pairs: { row: PairRow; candidate: C; gap: number }[] = [];
  for (const row of rows)
    for (const candidate of saved) {
      if (row.cents === 0) continue;
      const matches = mirror ? candidate.cents === -row.cents : candidate.cents === row.cents;
      const gap = daysBetween(row.date, candidate.date);
      if (matches && gap <= windowDays) pairs.push({ row, candidate, gap });
    }
  pairs.sort(
    (a, b) =>
      a.gap - b.gap ||
      a.row.date.localeCompare(b.row.date) ||
      a.row.id.localeCompare(b.row.id) ||
      a.candidate.id.localeCompare(b.candidate.id),
  );
  const out = new Map<string, C>();
  const used = new Set<string>();
  for (const { row, candidate } of pairs) {
    if (out.has(row.id) || used.has(candidate.id)) continue;
    out.set(row.id, candidate);
    used.add(candidate.id);
  }
  return out;
}

// Which side a transfer goes from and to. `cents` is the statement row as seen from the import's account.
export function transferSides(
  importAccountId: string,
  otherAccountId: string,
  cents: number,
): { accountId: string; toAccountId: string } {
  return cents < 0
    ? { accountId: importAccountId, toAccountId: otherAccountId }
    : { accountId: otherAccountId, toAccountId: importAccountId };
}

// What the review offers for a row. A match is on by default; a text-only suggestion waits for an account.
export type TransferOffer =
  | {
      kind: "match";
      transactionId: string;
      accountId: string;
      accountName: string;
      date: IsoDate;
      amount: string;
    }
  | { kind: "suggest" };

// The other half already saved in an account but counted in a budget (or in a reversal pair): it can't be
// joined, so that account isn't offered for the row, which is imported as usual.
export type BlockedHalf = { accountId: string; accountName: string; date: IsoDate; amount: string };

// The form's value for a row: a matched transaction, or another account to record it as a transfer with.
export type TransferChoice =
  { kind: "match"; transactionId: string } | { kind: "account"; accountId: string };

export function parseTransferChoice(value: string, isId: (v: string) => boolean): TransferChoice | null {
  if (value.startsWith("match:")) {
    const id = value.slice("match:".length);
    return isId(id) ? { kind: "match", transactionId: id } : null;
  }
  return isId(value) ? { kind: "account", accountId: value } : null;
}
