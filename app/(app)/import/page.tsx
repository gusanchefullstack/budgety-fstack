import Link from "next/link";
import type { ReactNode } from "react";
import { LandmarkIcon } from "lucide-react";
import { requireAppUser } from "@/lib/auth/session";
import { requestLocale } from "@/lib/i18n/locale";
import { startImportAction } from "@/actions/imports";
import { EntityPageHeader } from "@/components/entities/EntityPageHeader";
import { ImportStepper } from "@/components/imports/ImportStepper";
import { StatementUpload } from "@/components/imports/StatementUpload";
import { UnfinishedImports } from "@/components/imports/UnfinishedImports";
import { getDb } from "@/lib/data/db";
import { listUnfinishedImports } from "@/lib/data/imports";
import { statementPrefix } from "@/lib/domain/imports";
import { blobEnv } from "@/lib/integrations/blob";
import { isFakeMode } from "@/lib/integrations/mode";

export const metadata = { title: "Import · Budgety" };

const BACK: Record<string, { href: string; label: string }> = {
  accounts: { href: "/accounts", label: "Accounts" },
  payors: { href: "/payors", label: "Payors" },
  providers: { href: "/providers", label: "Providers" },
  transactions: { href: "/transactions", label: "Transactions" },
};

// S-20 (F-19): upload a statement; unfinished imports can be picked up again (D-102). Plaid is P9.
export default async function ImportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<ReactNode> {
  const { user } = await requireAppUser();
  const [params, locale, unfinished] = await Promise.all([
    searchParams,
    requestLocale(),
    listUnfinishedImports(getDb(), user.id),
  ]);
  const back = BACK[String(params.from ?? "")] ?? BACK.transactions!;
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <EntityPageHeader backHref={back.href} backLabel={back.label} title="Import" />
      <p className="-mt-3 text-sm text-muted-foreground">
        Bring in a bank or card statement. You review everything before it is added.
      </p>
      <ImportStepper current="Upload" />
      <StatementUpload
        start={startImportAction}
        target={{ prefix: statementPrefix(blobEnv(), user.id), fake: isFakeMode() }}
      />
      <section
        aria-labelledby="plaid-heading"
        className="flex items-center gap-3 rounded-xl border p-4 text-sm text-muted-foreground"
      >
        <LandmarkIcon aria-hidden className="size-5 shrink-0" />
        <span className="flex-1">
          <span id="plaid-heading" className="font-medium text-foreground">
            Connect a bank
          </span>{" "}
          — import straight from your bank.
        </span>
        <span className="rounded-full border px-2 py-0.5 text-xs">Coming soon</span>
      </section>
      <UnfinishedImports imports={unfinished} locale={locale} />
      <p className="text-xs text-muted-foreground">
        Your file is deleted as soon as it has been read; only the rows you import are kept.{" "}
        <Link href="/settings" className="underline underline-offset-2">
          Privacy settings
        </Link>
      </p>
    </div>
  );
}
