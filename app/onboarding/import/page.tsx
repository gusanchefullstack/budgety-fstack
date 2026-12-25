import Link from "next/link";
import type { ReactNode } from "react";
import { CircleCheckIcon } from "lucide-react";
import { startImportAction } from "@/actions/imports";
import {
  connectBankAction,
  createLinkTokenAction,
  disconnectBankAction,
  refreshBankAction,
} from "@/actions/bank";
import { BankConnections } from "@/components/imports/BankConnection";
import { StatementUpload } from "@/components/imports/StatementUpload";
import { UnfinishedImports } from "@/components/imports/UnfinishedImports";
import { SetupStep } from "@/components/onboarding/SetupStep";
import { requireOnboardingPage } from "@/lib/auth/session";
import { getDb } from "@/lib/data/db";
import { listUnfinishedImports, recentImports } from "@/lib/data/imports";
import { bankConnectionViews } from "@/lib/data/plaid";
import { statementPrefix } from "@/lib/domain/imports";
import { MAX_BANKS } from "@/lib/domain/plaid";
import { requestLocale } from "@/lib/i18n/locale";
import { blobEnv } from "@/lib/integrations/blob";
import { featureOn, isFakeMode } from "@/lib/integrations/mode";

export const metadata = { title: "Import · Setup · Budgety" };

// D-147 / AC-05.10: setup step 2. A statement (or a bank) brings accounts, payors, providers and
// transactions in one go; the review is the usual one (S-20) and leads back here. Optional.
export default async function SetupImportPage(): Promise<ReactNode> {
  const { user } = await requireOnboardingPage("import");
  const db = getDb();
  const plaid = featureOn("PLAID");
  const [locale, unfinished, finished, bank] = await Promise.all([
    requestLocale(),
    listUnfinishedImports(db, user.id),
    recentImports(db, user.id, 10),
    plaid ? bankConnectionViews(db, user.id) : [],
  ]);
  const imported = finished.length > 0;
  return (
    <SetupStep
      step="import"
      title="Start from your statements"
      description="Upload your bank and card statements (PDF, CSV or XLSX), several at once if you like. Budgety reads the accounts, who paid you, whom you paid and the transactions, and you review everything before it is added. Or skip and add things by hand."
      continueLabel={imported ? "Continue" : "Skip, I'll add them by hand"}
      skips={!imported}
    >
      {imported ? (
        <section aria-labelledby="imported-heading" className="flex flex-col gap-2">
          <h2 id="imported-heading" className="text-sm font-semibold">
            Imported
          </h2>
          <ul className="flex flex-col divide-y rounded-lg border">
            {finished.map((job) => (
              <li key={job.id} className="flex items-center gap-3 p-3 text-sm">
                <CircleCheckIcon aria-hidden className="size-4 shrink-0 text-success" />
                <span className="min-w-0 flex-1 truncate font-medium">{job.fileName}</span>
                <span className="shrink-0 text-muted-foreground">
                  {job.imported} {job.imported === 1 ? "transaction" : "transactions"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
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
    </SetupStep>
  );
}
