import type { ReactNode } from "react";
import { requireAppUser } from "@/lib/auth/session";
import { getDb } from "@/lib/data/db";
import { listSelectablePayors } from "@/lib/data/payors";
import { listSelectableProviders } from "@/lib/data/providers";
import { selectableAccounts } from "@/lib/data/transactions";
import { todayIn } from "@/lib/domain/dates";
import { receiptPrefix } from "@/lib/domain/receipts";
import { blobEnv } from "@/lib/integrations/blob";
import { isFakeMode } from "@/lib/integrations/mode";
import {
  createProviderFromReceiptAction,
  saveTransactionAction,
  scanReceiptAction,
} from "@/actions/transactions";
import { TransactionForm } from "@/components/transactions/TransactionForm";
import { EntityPageHeader } from "@/components/entities/EntityPageHeader";
import { currencyOptions } from "@/components/entities/fieldSpecs";

export const metadata = { title: "New transaction · Budgety" };

// S-13: manual entry or receipt scan (F-16, F-17). Saved as Confirmed, then the allocation rule runs.
// ?account= preselects an account (from its page).
export default async function NewTransactionPage({
  searchParams,
}: {
  searchParams: Promise<{ account?: string }>;
}): Promise<ReactNode> {
  const { user, profile } = await requireAppUser();
  const db = getDb();
  const [accounts, payors, providers, params] = await Promise.all([
    selectableAccounts(db, user.id),
    listSelectablePayors(db, user.id),
    listSelectableProviders(db, user.id),
    searchParams,
  ]);
  const first = accounts.find((a) => a.id === params.account) ?? accounts[0];
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <EntityPageHeader backHref="/transactions" backLabel="Transactions" title="New transaction" />
      <TransactionForm
        action={saveTransactionAction}
        createProvider={createProviderFromReceiptAction}
        scan={{
          read: scanReceiptAction,
          upload: { prefix: receiptPrefix(blobEnv(), user.id), fake: isFakeMode() },
        }}
        accounts={accounts.map((a) => ({
          value: a.id,
          label: `${a.name} (${a.currency})`,
          currency: a.currency,
        }))}
        payors={payors.map((p) => ({ value: p.id, label: p.name }))}
        providers={providers.map((p) => ({ value: p.id, label: p.name }))}
        currencies={currencyOptions()}
        defaults={{
          type: "expense",
          date: todayIn(profile.timezone),
          accountId: first?.id ?? "",
          currency: first?.currency ?? "",
        }}
        cancelHref="/transactions"
        submitLabel="Save transaction"
      />
    </div>
  );
}
