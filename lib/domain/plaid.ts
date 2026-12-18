import type { AccountType } from "@/lib/domain/entities";
import type { IsoDate } from "@/lib/domain/dates";
import type { ExtractedRow } from "@/lib/domain/statements";

// F-20: Plaid data in the shapes the import review already uses (D-102). Pure, so it is unit tested.

export const PLAID_DAYS_REQUESTED = 365; // AC-20.1: up to 12 months.
export const MAX_BANKS = 5; // D-126: banks a user can connect.

export type PlaidAccountInfo = {
  accountId: string;
  name: string;
  mask: string | null;
  type: string; // depository, credit, loan, investment, other
  subtype: string | null;
  currency: string | null;
  // Plaid's current balance: what is in a depository account, what is owed on a credit one.
  current: number | null;
};

export type PlaidTxInfo = {
  transactionId: string;
  accountId: string;
  date: IsoDate;
  // Plaid's sign: positive is money leaving the account.
  amount: number;
  name: string;
  merchantName: string | null;
  category: string | null; // personal_finance_category.primary
  pending: boolean;
  currency: string | null;
};

export type PlaidRow = ExtractedRow & { plaidId: string };

// D-127: only accounts a budget runs on are linked: bank (depository) and credit. Loans and investments stay out.
export function isBudgetAccount(a: Pick<PlaidAccountInfo, "type">): boolean {
  return a.type === "depository" || a.type === "credit";
}

export function accountKind(type: string, subtype: string | null): AccountType {
  if (type === "credit") return "credit_card";
  if (type === "investment") return "brokerage";
  if (type === "depository")
    return subtype === "savings" || subtype === "cd" || subtype === "money market" ? "savings" : "checking";
  return "other";
}

// What the star shows for each account.
export function starKind(type: string, subtype: string | null): "checking" | "savings" | "credit" | "other" {
  const kind = accountKind(type, subtype);
  return kind === "credit_card" ? "credit" : kind === "checking" || kind === "savings" ? kind : "other";
}

// Our balance in cents: credit balances (owed) are negative here.
export function balanceCents(a: Pick<PlaidAccountInfo, "type" | "current">): number | null {
  if (a.current === null) return null;
  const cents = Math.round(a.current * 100);
  return a.type === "credit" || a.type === "loan" ? -cents : cents;
}

// Plaid's personal finance categories, as a payor or provider category hint for the review.
const PROVIDER_HINT: Record<string, string> = {
  RENT_AND_UTILITIES: "utilities",
  MEDICAL: "healthcare",
  FOOD_AND_DRINK: "groceries",
  TRANSPORTATION: "transport",
  TRAVEL: "transport",
  ENTERTAINMENT: "entertainment",
  HOME_IMPROVEMENT: "housing",
};
const PAYOR_HINT: Record<string, string> = { INCOME: "employer" };

export function categoryHint(category: string | null, cents: number): string | null {
  if (!category) return null;
  return (cents > 0 ? PAYOR_HINT : PROVIDER_HINT)[category] ?? null;
}

// Posted transactions only: a pending one is later removed and added again, posted, with a new id.
export function plaidRows(txs: PlaidTxInfo[], accountId: string): PlaidRow[] {
  return txs
    .filter((t) => t.accountId === accountId && !t.pending && Number.isFinite(t.amount) && t.amount !== 0)
    .map((t) => {
      const cents = -Math.round(t.amount * 100);
      const counterparty = (t.merchantName ?? "").trim() || t.name.trim() || null;
      return {
        date: t.date,
        cents,
        description: t.name.trim().slice(0, 200) || "Bank transaction",
        counterparty,
        category: categoryHint(t.category, cents),
        plaidId: t.transactionId,
      };
    })
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

export function accountLabel(institution: string, a: Pick<PlaidAccountInfo, "name" | "mask">): string {
  return `${institution} · ${a.name}${a.mask ? ` ····${a.mask}` : ""}`.slice(0, 100);
}
