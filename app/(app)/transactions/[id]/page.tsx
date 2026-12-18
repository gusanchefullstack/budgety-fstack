import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { requireAppUser } from "@/lib/auth/session";
import { requestLocale } from "@/lib/i18n/locale";
import { isUuid } from "@/lib/domain/ids";
import { formatDate } from "@/lib/domain/dates";
import { formatMoney, trimDecimal } from "@/lib/domain/entities";
import {
  canEdit,
  canReverse,
  transactionTitle,
  transactionTypeLabels,
  type TransactionView,
} from "@/lib/domain/transactions";
import { getDb } from "@/lib/data/db";
import { listSelectablePayors } from "@/lib/data/payors";
import { listSelectableProviders } from "@/lib/data/providers";
import { budgetCovering, getTransaction, selectableAccounts } from "@/lib/data/transactions";
import { FormMessage } from "@/components/auth/FormMessage";
import { createProviderFromReceiptAction, saveTransactionAction } from "@/actions/transactions";
import { Section } from "@/components/common/Section";
import { BrandIcon } from "@/components/entities/BrandIcon";
import { EntityPageHeader } from "@/components/entities/EntityPageHeader";
import { currencyOptions } from "@/components/entities/fieldSpecs";
import { TransactionForm } from "@/components/transactions/TransactionForm";
import { TransactionStatusChip } from "@/components/transactions/TransactionStatusChip";
import { ReverseTransaction } from "@/components/transactions/ReverseTransaction";
import { AllocateTransaction } from "@/components/transactions/AllocateTransaction";
import { DeleteTransaction } from "@/components/transactions/DeleteTransaction";
import { ConfirmOne } from "@/components/transactions/ConfirmOne";

export const metadata = { title: "Transaction · Budgety" };

const SOURCE_LABELS: Record<TransactionView["source"], string> = {
  manual: "Entered by hand",
  receipt: "Scanned receipt",
  statement: "Statement import",
  plaid: "Bank connection",
};

function Row({ label, children }: { label: string; children: ReactNode }): ReactNode {
  return (
    <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-4">
      <dt className="text-sm text-muted-foreground sm:w-40 sm:shrink-0">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}

// S-13 for an existing transaction: details; Edit and Delete while Pending/Confirmed (AC-16.3); Reverse
// only when Allocated (AC-16.4); Allocate when it needs review (D-095).
export default async function TransactionPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ message?: string }>;
}): Promise<ReactNode> {
  const { user } = await requireAppUser();
  const [{ id }, { message }] = await Promise.all([params, searchParams]);
  if (!isUuid(id)) notFound();
  const db = getDb();
  const tx = await getTransaction(db, user.id, id);
  if (!tx) notFound();
  const editable = canEdit(tx);
  const reviewing = tx.status === "confirmed" && tx.needsReview;
  // AC-10.4 / AC-11.4: pickers list active entities, plus the ones this transaction already uses.
  const [locale, accounts, payors, providers, covering] = await Promise.all([
    requestLocale(),
    editable ? selectableAccounts(db, user.id, [tx.account.id, tx.toAccount?.id ?? tx.account.id]) : [],
    editable ? listSelectablePayors(db, user.id) : [],
    editable ? listSelectableProviders(db, user.id) : [],
    reviewing ? budgetCovering(db, user.id, tx.date) : null,
  ]);
  const withCurrent = (options: { id: string; name: string }[], kind: "income" | "expense") => {
    const list = options.map((o) => ({ value: o.id, label: o.name }));
    if (tx.type === kind && tx.counterparty && !list.some((o) => o.value === tx.counterparty?.id))
      list.push({ value: tx.counterparty.id, label: `${tx.counterparty.name} (archived)` });
    return list;
  };
  const money = (amount: string, currency: string) => formatMoney(amount, currency, locale);
  const title = transactionTitle(tx);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <EntityPageHeader
        backHref="/transactions"
        backLabel="Transactions"
        title={title}
        icon={
          <BrandIcon
            name={tx.counterparty?.name ?? tx.account.name}
            domain={tx.counterparty?.domain ?? null}
            size="lg"
          />
        }
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <TransactionStatusChip tx={tx} />
            {transactionTypeLabels[tx.type]} · {formatDate(tx.date, locale)}
          </span>
        }
      />

      <FormMessage tone="success" message={typeof message === "string" ? message : undefined} />

      <Section id="details" title="Details">
        <dl className="flex flex-col gap-3">
          <Row label="Amount">
            <span className="tabular-nums">{money(tx.amount, tx.currency)}</span>
            {tx.reversalOfId ? " (reversal)" : ""}
          </Row>
          <Row label={tx.type === "transfer" ? "From account" : "Account"}>
            {tx.account.name}
            {tx.account.currency !== tx.currency ? ` · ${money(tx.accountAmount, tx.account.currency)}` : ""}
          </Row>
          {tx.toAccount ? (
            <Row label="To account">
              {tx.toAccount.name}
              {tx.toAccount.currency !== tx.currency
                ? ` · ${money(tx.toAccountAmount ?? tx.amount, tx.toAccount.currency)}`
                : ""}
            </Row>
          ) : null}
          {tx.counterparty ? (
            <Row label={tx.type === "income" ? "Payor" : "Provider"}>{tx.counterparty.name}</Row>
          ) : null}
          <Row label="Source">{SOURCE_LABELS[tx.source]}</Row>
          {tx.allocation ? (
            <>
              <Row label="Allocated to">
                <Link
                  href={`/budgets/${tx.allocation.budgetId}`}
                  className="text-primary underline-offset-4 hover:underline"
                >
                  {tx.allocation.budgetName}
                </Link>{" "}
                · {tx.allocation.itemName} ·{" "}
                <Link
                  href={`/transactions?bucket=${tx.allocation.bucketId}`}
                  className="text-primary underline-offset-4 hover:underline"
                >
                  {formatDate(tx.allocation.periodStart, locale)} –{" "}
                  {formatDate(tx.allocation.periodEnd, locale)}
                </Link>
              </Row>
              {tx.baseAmount && tx.allocation.baseCurrency !== tx.currency ? (
                <Row label="In budget currency">
                  {money(tx.baseAmount, tx.allocation.baseCurrency)} at {trimDecimal(tx.fxRate ?? "1")} (rate
                  on {formatDate(tx.date, locale)})
                </Row>
              ) : null}
            </>
          ) : null}
          {tx.reversalOfId ? (
            <Row label="Reverses">
              <Link
                href={`/transactions/${tx.reversalOfId}`}
                className="text-primary underline-offset-4 hover:underline"
              >
                the original transaction
              </Link>
            </Row>
          ) : null}
          {tx.reversedById ? (
            <Row label="Reversed by">
              <Link
                href={`/transactions/${tx.reversedById}`}
                className="text-primary underline-offset-4 hover:underline"
              >
                its reversal
              </Link>
            </Row>
          ) : null}
        </dl>
      </Section>

      {reviewing && covering ? (
        <Section
          id="allocate"
          title="Needs review"
          description="No single item of your budget matches this transaction. Choose where it counts."
        >
          <AllocateTransaction
            id={tx.id}
            budgetName={covering.name}
            items={covering.items
              .filter((item) => item.kind === tx.type)
              .map((item) => ({ value: item.id, label: item.name }))}
          />
        </Section>
      ) : null}

      {tx.status === "pending" ? (
        <Section
          id="confirm"
          title="Waiting for confirmation"
          description="Imported transactions count once you confirm them."
        >
          <ConfirmOne id={tx.id} />
        </Section>
      ) : null}

      {canReverse(tx) ? (
        <Section
          id="reverse"
          title="Correct this transaction"
          description="Allocated transactions can't be edited or deleted."
        >
          <ReverseTransaction id={tx.id} summary={`${title} (${money(tx.amount, tx.currency)})`} />
        </Section>
      ) : null}

      {editable ? (
        <>
          <Section id="edit" title="Edit">
            <TransactionForm
              action={saveTransactionAction}
              createProvider={createProviderFromReceiptAction}
              id={tx.id}
              accounts={accounts.map((a) => ({
                value: a.id,
                label: `${a.name} (${a.currency})`,
                currency: a.currency,
              }))}
              payors={withCurrent(payors, "income")}
              providers={withCurrent(providers, "expense")}
              currencies={currencyOptions()}
              defaults={{
                type: tx.type,
                date: tx.date,
                amount: trimDecimal(tx.amount),
                currency: tx.currency,
                description: tx.description,
                accountId: tx.account.id,
                toAccountId: tx.toAccount?.id ?? "",
                payorId: tx.type === "income" ? (tx.counterparty?.id ?? "") : "",
                providerId: tx.type === "expense" ? (tx.counterparty?.id ?? "") : "",
                source: tx.source,
              }}
              cancelHref={`/transactions/${tx.id}`}
              submitLabel="Save changes"
            />
          </Section>
          <Section id="danger" title="Delete">
            <DeleteTransaction id={tx.id} />
          </Section>
        </>
      ) : null}
    </div>
  );
}
