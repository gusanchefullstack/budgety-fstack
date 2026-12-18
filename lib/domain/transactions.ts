// F-16 transaction rules (spec §6.2 rules 7–11, D-011, D-031, D-094, D-097): types, lifecycle, the form,
// balance effects and list views. Pure: no I/O.
import { CURRENCY_REQUIRED, isValidCurrency, parseAmount } from "./entities";
import { REQUIRED, type FieldErrors, type FormResult } from "./entityForms";
import { sumAmounts } from "./buckets";
import { isIsoDate, type IsoDate } from "./dates";
import { isUuid } from "./ids";
import { oneOf, type ListSpec } from "./listQuery";

export const transactionTypes = ["income", "expense", "transfer"] as const;
export type TransactionType = (typeof transactionTypes)[number];
export const transactionTypeLabels: Record<TransactionType, string> = {
  income: "Income",
  expense: "Expense",
  transfer: "Transfer",
};

export const transactionStatuses = ["pending", "confirmed", "allocated"] as const;
export type TransactionStatus = (typeof transactionStatuses)[number];
export const transactionStatusLabels: Record<TransactionStatus, string> = {
  pending: "Pending",
  confirmed: "Confirmed",
  allocated: "Allocated",
};

export const transactionSources = ["manual", "receipt", "statement", "plaid"] as const;
export type TransactionSource = (typeof transactionSources)[number];

export const MAX_DESCRIPTION_LENGTH = 200;

export const TRANSACTION_MESSAGES = {
  choosePayor: "Choose a payor",
  chooseProvider: "Choose a provider",
  chooseAccount: "Choose an account",
  chooseToAccount: "Choose the account the money goes to",
  sameAccount: "Choose two different accounts",
  locked: "Allocated transactions can't be edited or deleted. Reverse it instead.",
  noRate: (date: IsoDate) => `We couldn't get the exchange rate for ${date}. Try again later.`,
  saved: "Transaction saved.",
  allocatedTo: (item: string) => `Saved and allocated to ${item}.`,
  needsReview: "Saved. It needs review: no single budget item matches it.",
  unallocated: "Saved. Its date is outside every budget, so it stays unallocated.",
  deleted: "Transaction deleted.",
  reversed: "Reversal created. The pair nets to 0 in its bucket.",
  alreadyReversed: "This transaction has already been reversed.",
  manualAllocated: (item: string) => `Allocated to ${item}.`,
  noBucket: "The transaction's date is outside this item's buckets.",
  chooseItem: "Choose an item",
  confirmed: (count: number) =>
    count === 1 ? "1 transaction confirmed." : `${count} transactions confirmed.`,
  receiptUnreadable: "We couldn't read this receipt. Enter it manually",
} as const;

// --- Lifecycle (D-031, rule 10) ---

// A transaction in a reversal pair stays as it is, even if a budget change unallocated the pair.
export function canEdit(tx: {
  status: TransactionStatus;
  reversalOfId: string | null;
  reversedById: string | null;
}): boolean {
  return tx.status !== "allocated" && tx.reversalOfId === null && tx.reversedById === null;
}

export function canReverse(tx: {
  status: TransactionStatus;
  reversalOfId: string | null;
  reversedById: string | null;
}): boolean {
  return tx.status === "allocated" && tx.reversalOfId === null && tx.reversedById === null;
}

// Amounts are stored positive (CHECK amount > 0); a reversal counts with the opposite sign.
export function signed(amount: string, isReversal: boolean): string {
  return isReversal ? sumAmounts([`-${amount}`]) : amount;
}

// --- Balances (AC-16.6, AC-16.8, D-094) ---

export type BalanceSource = {
  type: TransactionType;
  status: TransactionStatus;
  accountId: string;
  toAccountId: string | null;
  // The amount in the account's currency, and for transfers the amount credited to the target account.
  accountAmount: string;
  toAccountAmount: string | null;
  isReversal: boolean;
};

export type BalanceDelta = { accountId: string; delta: string };

// What a transaction does to account balances. Pending transactions (imports to confirm) do nothing yet.
export function balanceDeltas(tx: BalanceSource): BalanceDelta[] {
  if (tx.status === "pending") return [];
  const sign = (value: string, negative: boolean) =>
    negative !== tx.isReversal ? sumAmounts([`-${value}`]) : sumAmounts([value]);
  if (tx.type === "income") return [{ accountId: tx.accountId, delta: sign(tx.accountAmount, false) }];
  if (tx.type === "expense") return [{ accountId: tx.accountId, delta: sign(tx.accountAmount, true) }];
  return [
    { accountId: tx.accountId, delta: sign(tx.accountAmount, true) },
    { accountId: tx.toAccountId ?? "", delta: sign(tx.toAccountAmount ?? tx.accountAmount, false) },
  ];
}

// The deltas that undo a transaction (delete, or the "before" half of an edit).
export function invertDeltas(deltas: BalanceDelta[]): BalanceDelta[] {
  return deltas.map((d) => ({ accountId: d.accountId, delta: sumAmounts([`-${d.delta}`]) }));
}

// Sums deltas per account, dropping zeros, so an edit touches each account once. Sorted by account, so two
// opposite transfers saved at once lock the accounts in the same order (no deadlock).
export function mergeDeltas(deltas: BalanceDelta[]): BalanceDelta[] {
  const byAccount = new Map<string, string[]>();
  for (const d of deltas) byAccount.set(d.accountId, [...(byAccount.get(d.accountId) ?? []), d.delta]);
  return [...byAccount]
    .map(([accountId, list]) => ({ accountId, delta: sumAmounts(list) }))
    .filter((d) => d.delta !== "0")
    .sort((a, b) => (a.accountId < b.accountId ? -1 : 1));
}

// --- The form (S-13, AC-16.2) ---

export const transactionFields = [
  "type",
  "date",
  "amount",
  "currency",
  "description",
  "accountId",
  "toAccountId",
  "payorId",
  "providerId",
] as const;
export type TransactionField = (typeof transactionFields)[number];

export type TransactionInput = {
  type: TransactionType;
  date: IsoDate;
  amount: string;
  currency: string;
  description: string;
  accountId: string;
  toAccountId: string | null;
  payorId: string | null;
  providerId: string | null;
};

type Raw = Record<string, string | undefined>;
const text = (raw: Raw, key: string) => (raw[key] ?? "").trim();

export function parseTransactionForm(raw: Raw): FormResult<TransactionField, TransactionInput> {
  const errors: FieldErrors<TransactionField> = {};
  const type = text(raw, "type") as TransactionType;
  if (!transactionTypes.includes(type)) errors.type = ["Choose income, expense or transfer"];

  const date = text(raw, "date");
  if (!date) errors.date = [REQUIRED];
  else if (!isIsoDate(date)) errors.date = ["Enter a valid date"];

  const currency = text(raw, "currency").toUpperCase();
  if (!currency) errors.currency = [CURRENCY_REQUIRED];
  else if (!isValidCurrency(currency)) errors.currency = ["Choose a valid ISO 4217 currency"];

  const rawAmount = text(raw, "amount");
  const amount = rawAmount ? parseAmount(rawAmount, isValidCurrency(currency) ? currency : "USD") : null;
  if (!rawAmount) errors.amount = [REQUIRED];
  else if (amount === null || amount.startsWith("-") || Number(amount) === 0)
    errors.amount = ["Enter an amount greater than 0"];

  const description = text(raw, "description");
  if (description.length > MAX_DESCRIPTION_LENGTH)
    errors.description = [`Use ${MAX_DESCRIPTION_LENGTH} characters or fewer`];

  const id = (key: TransactionField) => {
    const value = text(raw, key);
    return value && isUuid(value) ? value : null;
  };
  const accountId = id("accountId");
  if (!accountId) errors.accountId = [TRANSACTION_MESSAGES.chooseAccount];
  let toAccountId: string | null = null;
  let payorId: string | null = null;
  let providerId: string | null = null;
  if (type === "income") {
    payorId = id("payorId");
    if (!payorId) errors.payorId = [TRANSACTION_MESSAGES.choosePayor];
  } else if (type === "expense") {
    providerId = id("providerId");
    if (!providerId) errors.providerId = [TRANSACTION_MESSAGES.chooseProvider];
  } else if (type === "transfer") {
    toAccountId = id("toAccountId");
    if (!toAccountId) errors.toAccountId = [TRANSACTION_MESSAGES.chooseToAccount];
    else if (toAccountId === accountId) errors.toAccountId = [TRANSACTION_MESSAGES.sameAccount];
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    data: {
      type,
      date,
      amount: amount ?? "0",
      currency,
      description,
      accountId: accountId ?? "",
      toAccountId,
      payorId,
      providerId,
    },
  };
}

// --- Lists (S-12, F-12, AC-16.7) ---

export const transactionTabs = ["all", "review", "pending"] as const;
export type TransactionTab = (typeof transactionTabs)[number];
export const transactionTabLabels: Record<TransactionTab, string> = {
  all: "All",
  review: "Needs review",
  pending: "Pending",
};

export function parseTab(value: string | string[] | undefined): TransactionTab {
  const first = Array.isArray(value) ? value[0] : value;
  return transactionTabs.find((tab) => tab === first) ?? "all";
}

// "Allocation" filter on the All tab: allocated, or unallocated (outside every budget, D-097).
export const allocationFilters = ["allocated", "unallocated"] as const;

export const transactionListSpec = {
  sorts: ["date", "amount", "name", "created"],
  defaultSort: "date",
  defaultDir: "desc",
  filters: {
    type: oneOf(transactionTypes),
    allocation: oneOf(allocationFilters),
    account: isUuid,
    bucket: isUuid,
    currency: isValidCurrency,
    // AC-12.2: the date range, both ends included.
    from: isIsoDate,
    to: isIsoDate,
  },
} as const satisfies ListSpec;
export type TransactionListSpec = typeof transactionListSpec;

// What the transaction screens read (S-12, S-13), as the data layer returns it.
export type TransactionView = {
  id: string;
  type: TransactionType;
  date: IsoDate;
  amount: string;
  currency: string;
  description: string;
  status: TransactionStatus;
  source: TransactionSource;
  account: { id: string; name: string; currency: string };
  toAccount: { id: string; name: string; currency: string } | null;
  counterparty: { id: string; name: string; domain: string | null } | null;
  accountAmount: string;
  toAccountAmount: string | null;
  fxRate: string | null;
  baseAmount: string | null;
  allocation: {
    budgetId: string;
    budgetName: string;
    baseCurrency: string;
    itemId: string;
    itemName: string;
    bucketId: string;
    periodStart: IsoDate;
    periodEnd: IsoDate;
  } | null;
  reversalOfId: string | null;
  reversedById: string | null;
  // Confirmed income/expense inside a budget that the rule couldn't place (AC-18.2, D-097).
  needsReview: boolean;
  createdAt: Date;
};

// The name a row shows: the description, else the counterparty, else the type.
export function transactionTitle(
  tx: Pick<TransactionView, "description" | "counterparty" | "type" | "toAccount">,
): string {
  if (tx.description) return tx.description;
  if (tx.counterparty) return tx.counterparty.name;
  if (tx.type === "transfer" && tx.toAccount) return `Transfer to ${tx.toAccount.name}`;
  return transactionTypeLabels[tx.type];
}

export function statusLabel(tx: Pick<TransactionView, "status" | "needsReview" | "type">): string {
  if (tx.status === "confirmed" && tx.needsReview) return "Needs review";
  if (tx.status === "confirmed" && tx.type !== "transfer") return "Unallocated";
  return transactionStatusLabels[tx.status];
}
