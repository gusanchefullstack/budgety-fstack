import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeftRightIcon } from "lucide-react";
import { requireAppUser } from "@/lib/auth/session";
import { requestLocale } from "@/lib/i18n/locale";
import { formatDate } from "@/lib/domain/dates";
import {
  clearFilters,
  hasActiveFilters,
  parseListQuery,
  queryParams,
  toSearchString,
  type RawSearchParams,
} from "@/lib/domain/listQuery";
import {
  parseTab,
  transactionListSpec,
  transactionTitle,
  transactionTypeLabels,
  transactionTypes,
} from "@/lib/domain/transactions";
import { getDb } from "@/lib/data/db";
import { countTransactions, listTransactions, selectableAccounts } from "@/lib/data/transactions";
import { FormMessage } from "@/components/auth/FormMessage";
import { EntityListLayout } from "@/components/lists/EntityListLayout";
import { BrandIcon } from "@/components/entities/BrandIcon";
import { currencyOptions } from "@/components/entities/fieldSpecs";
import { TransactionTabs } from "@/components/transactions/TransactionTabs";
import { TransactionStatusChip } from "@/components/transactions/TransactionStatusChip";
import { TransactionAmount } from "@/components/transactions/TransactionAmount";
import { ConfirmPending } from "@/components/transactions/ConfirmPending";
import { AllocationSuggestionPanel } from "@/components/transactions/AllocationSuggestionPanel";
import { cn } from "@/lib/utils";
import { SuggestionLoader } from "@/components/transactions/SuggestionLoader";
import { suggestionViews } from "@/lib/data/allocationSuggestions";
import { currentAiState } from "@/lib/ai/meter";

// Keeps the current tab on a list URL (the tab isn't part of the F-12 query spec).
function withTab(href: string, tab: string): string {
  if (tab === "all") return href;
  return `${href}${href.includes("?") ? "&" : "?"}tab=${tab}`;
}

export const metadata = { title: "Transactions · Budgety" };

const TAB_EMPTY = {
  review: "Nothing needs review. Every transaction inside a budget is allocated.",
  pending: "No imported transactions are waiting for confirmation.",
} as const;

// S-12 (F-16, F-18, F-12): tabs All · Needs review · Pending; a bucket's transactions via ?bucket= (D-092).
export default async function TransactionsPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}): Promise<ReactNode> {
  const { user } = await requireAppUser();
  const params = await searchParams;
  const tab = parseTab(params.tab);
  const query = parseListQuery(transactionListSpec, params);
  const db = getDb();
  const [result, counts, accounts, locale] = await Promise.all([
    listTransactions(db, user.id, query, tab),
    countTransactions(db, user.id),
    selectableAccounts(db, user.id, query.filters.account ? [query.filters.account] : []),
    requestLocale(),
  ]);
  const totalOwned = counts.all;
  const shown = { ...query, page: result.page };
  const tabParam: Record<string, string> = tab === "all" ? {} : { tab };
  const bucketView = query.filters.bucket ? result.rows[0]?.allocation : undefined;
  // AC-18.3 / D-113: stored AG-02 suggestions for the review rows on screen; the rest are asked for once.
  const reviewIds = tab === "review" ? result.rows.map((r) => r.id) : [];
  const [suggestions, aiState] =
    tab === "review"
      ? await Promise.all([suggestionViews(db, user.id, reviewIds), currentAiState(db)])
      : [new Map(), "ok" as const];
  const missing = reviewIds.filter((id) => !suggestions.has(id));
  const message = typeof params.message === "string" ? params.message : undefined;

  return (
    <>
      {message ? (
        <div className="mb-4">
          <FormMessage tone="success" message={message} />
        </div>
      ) : null}
      <EntityListLayout
        title="Transactions"
        description="Everything you earned, spent and moved, and where it counts in your budget."
        addHref="/transactions/new"
        addLabel="New transaction"
        totalOwned={totalOwned}
        empty={{
          icon: ArrowLeftRightIcon,
          title: "No transactions yet",
          description: "Record an income, an expense or a transfer, or scan a receipt.",
        }}
        beforeToolbar={
          <>
            <TransactionTabs current={tab} counts={counts} />
            {bucketView ? (
              <p className="text-sm text-muted-foreground" data-testid="bucket-filter">
                Showing the transactions allocated to <strong>{bucketView.itemName}</strong>,{" "}
                {formatDate(bucketView.periodStart, locale)} – {formatDate(bucketView.periodEnd, locale)}.{" "}
                <Link
                  href={`/budgets/${bucketView.budgetId}`}
                  className="text-primary underline-offset-4 hover:underline"
                >
                  Back to {bucketView.budgetName}
                </Link>
              </p>
            ) : null}
          </>
        }
        emptyView={
          tab !== "all" && !hasActiveFilters(query) ? (
            <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
              {TAB_EMPTY[tab]}
            </p>
          ) : undefined
        }
        toolbar={{
          params: { ...queryParams(transactionListSpec, shown), ...tabParam },
          searchLabel: "Search transactions",
          filters: [
            {
              key: "type",
              label: "Type",
              options: transactionTypes.map((type) => ({ value: type, label: transactionTypeLabels[type] })),
              allLabel: "All types",
            },
            ...(tab === "all"
              ? [
                  {
                    key: "allocation",
                    label: "Allocation",
                    options: [
                      { value: "allocated", label: "Allocated" },
                      { value: "unallocated", label: "Unallocated" },
                    ],
                    allLabel: "Any",
                  },
                ]
              : []),
            {
              key: "account",
              label: "Account",
              options: accounts.map((a) => ({ value: a.id, label: a.name })),
              allLabel: "All accounts",
            },
            { key: "currency", label: "Currency", options: currencyOptions(), allLabel: "All currencies" },
          ],
          dateFilters: [
            { key: "from", label: "From date" },
            { key: "to", label: "To date" },
          ],
          sortOptions: [
            { value: "date:desc", label: "Newest date first" },
            { value: "date:asc", label: "Oldest date first" },
            { value: "amount:desc", label: "Largest amount first" },
            { value: "amount:asc", label: "Smallest amount first" },
            { value: "name:asc", label: "Name A–Z" },
            { value: "name:desc", label: "Name Z–A" },
            { value: "created:desc", label: "Recently added" },
            { value: "created:asc", label: "First added" },
          ],
          sortValue: `${query.sort}:${query.dir}`,
        }}
        page={result.page}
        size={query.size}
        total={result.total}
        noun={{ one: "transaction", other: "transactions" }}
        clearHref={withTab(`/transactions${toSearchString(transactionListSpec, clearFilters(query))}`, tab)}
      >
        {tab === "pending" ? (
          <ConfirmPending rows={result.rows} locale={locale} />
        ) : (
          <ul className="flex flex-col gap-2" aria-label="Transactions">
            {result.rows.map((tx) => (
              <li key={tx.id} className={cn(tab === "review" && "rounded-lg border")}>
                <Link
                  href={`/transactions/${tx.id}`}
                  className={cn(
                    "flex items-center gap-3 rounded-lg p-3 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50",
                    tab !== "review" && "border",
                  )}
                >
                  <BrandIcon
                    name={tx.counterparty?.name ?? tx.account.name}
                    domain={tx.counterparty?.domain ?? null}
                  />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="flex items-center gap-2 font-medium">
                      <span className="truncate">{transactionTitle(tx)}</span>
                      <TransactionStatusChip tx={tx} />
                    </span>
                    <span className="truncate text-sm text-muted-foreground">
                      {formatDate(tx.date, locale)} · {transactionTypeLabels[tx.type]} · {tx.account.name}
                      {tx.toAccount ? ` → ${tx.toAccount.name}` : ""}
                      {tx.allocation ? ` · ${tx.allocation.itemName}` : ""}
                    </span>
                  </span>
                  <TransactionAmount tx={tx} locale={locale} />
                </Link>
                {tab === "review" ? (
                  <AllocationSuggestionPanel
                    transactionId={tx.id}
                    suggestion={
                      suggestions.get(tx.id) ??
                      (aiState === "stopped" ? { state: "none" } : { state: "pending" })
                    }
                    locale={locale}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {aiState !== "stopped" && missing.length > 0 ? <SuggestionLoader ids={missing} /> : null}
      </EntityListLayout>
    </>
  );
}
