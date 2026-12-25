import Link from "next/link";
import type { ReactNode } from "react";
import { requireAppUser } from "@/lib/auth/session";
import { requestLocale } from "@/lib/i18n/locale";
import { startImportAction } from "@/actions/imports";
import { EntityPageHeader } from "@/components/entities/EntityPageHeader";
import { ImportStepper } from "@/components/imports/ImportStepper";
import { StatementUpload } from "@/components/imports/StatementUpload";
import { BankConnections } from "@/components/imports/BankConnection";
import { UnfinishedImports } from "@/components/imports/UnfinishedImports";
import { getDb } from "@/lib/data/db";
import { listUnfinishedImports } from "@/lib/data/imports";
import { statementPrefix } from "@/lib/domain/imports";
import { blobEnv } from "@/lib/integrations/blob";
import { featureOn, isFakeMode } from "@/lib/integrations/mode";
import { bankConnectionViews } from "@/lib/data/plaid";
import { MAX_BANKS } from "@/lib/domain/plaid";
import {
  connectBankAction,
  createLinkTokenAction,
  disconnectBankAction,
  refreshBankAction,
} from "@/actions/bank";

export const metadata = { title: "Import · Budgety" };

const BACK: Record<string, { href: string; label: string }> = {
  accounts: { href: "/accounts", label: "Accounts" },
  payors: { href: "/payors", label: "Payors" },
  providers: { href: "/providers", label: "Providers" },
  transactions: { href: "/transactions", label: "Transactions" },
};

// S-20 (F-19, F-20): upload statements or connect a Plaid Sandbox bank; unfinished imports can be picked up
// again (D-102). Each linked account's transactions arrive as one of those imports.
export default async function ImportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<ReactNode> {
  const { user } = await requireAppUser();
  const plaid = featureOn("PLAID");
  const [params, locale, unfinished, bank] = await Promise.all([
    searchParams,
    requestLocale(),
    listUnfinishedImports(getDb(), user.id),
    plaid ? bankConnectionViews(getDb(), user.id) : [],
  ]);
  const back = BACK[String(params.from ?? "")] ?? BACK.transactions!;
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <EntityPageHeader backHref={back.href} backLabel={back.label} title="Import" />
      <p className="-mt-3 text-sm text-muted-foreground">
        Connect a bank or upload your statements. You review everything before it is added.
      </p>
      <ImportStepper current="Upload" />
      <StatementUpload
        start={startImportAction}
        target={{ prefix: statementPrefix(blobEnv(), user.id), fake: isFakeMode() }}
      />
      {plaid ? (
        <BankConnections
          connections={bank}
          locale={locale}
          fake={isFakeMode()}
          max={MAX_BANKS}
          actions={{
            createLinkToken: createLinkTokenAction,
            connect: connectBankAction,
            refresh: refreshBankAction,
            disconnect: disconnectBankAction,
          }}
        />
      ) : null}
      <UnfinishedImports imports={unfinished} locale={locale} />
      <p className="text-xs text-muted-foreground">
        Your files are deleted as soon as they have been read; only the rows you import are kept.{" "}
        <Link href="/settings" className="underline underline-offset-2">
          Privacy settings
        </Link>
      </p>
    </div>
  );
}
