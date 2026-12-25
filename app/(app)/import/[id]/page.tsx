import Link from "next/link";
import type { ReactNode } from "react";
import { CircleCheckIcon, FileWarningIcon } from "lucide-react";
import { requireAppUser } from "@/lib/auth/session";
import { requestLocale } from "@/lib/i18n/locale";
import { confirmImportAction, discardImportAction } from "@/actions/imports";
import { EntityPageHeader } from "@/components/entities/EntityPageHeader";
import { ExtractingState } from "@/components/imports/ExtractingState";
import { ImportReviewForm } from "@/components/imports/ImportReviewForm";
import { ImportStepper } from "@/components/imports/ImportStepper";
import { buttonVariants } from "@/components/ui/button";
import { PAYOR_CATEGORY_LABELS, payorCategories } from "@/lib/domain/entities";
import { CATEGORY_LABELS, providerCategories } from "@/lib/domain/providers";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/data/db";
import { getImportReview, listUnfinishedImports } from "@/lib/data/imports";
import { isUuid } from "@/lib/domain/ids";
import { isOnboarding } from "@/lib/domain/onboarding";

export const metadata = { title: "Review import · Budgety" };

// S-20 steps 2–4 for one import: Extracting → Review → Done (or the failure).
export default async function ImportReviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<ReactNode> {
  const { user, profile } = await requireAppUser();
  // D-147: during first-login setup the import is a setup step, so its links lead back there.
  const inSetup = isOnboarding(profile.onboardingStep);
  const importHref = inSetup ? "/onboarding/import" : "/import";
  const [{ id }, locale] = await Promise.all([params, requestLocale()]);
  if (!isUuid(id)) notFound();
  const review = await getImportReview(getDb(), user.id, id);
  if (!review) notFound();

  const header = (
    <EntityPageHeader
      backHref={importHref}
      backLabel={inSetup ? "Setup" : "Import"}
      title={review.fileName}
    />
  );

  if (review.status === "extracting")
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
        {header}
        <ImportStepper current="Extracting" />
        <ExtractingState fileName={review.fileName} />
      </div>
    );

  if (review.status === "failed")
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
        {header}
        <ImportStepper current="Extracting" />
        <section
          role="alert"
          className="flex flex-col items-center gap-3 rounded-xl border border-destructive/40 px-6 py-12 text-center"
        >
          <FileWarningIcon aria-hidden className="size-8 text-destructive" />
          <h2 className="text-lg font-semibold">{review.error}</h2>
          {review.errorDetail ? <p className="max-w-md text-sm">{review.errorDetail}</p> : null}
          <p className="max-w-md text-sm text-muted-foreground">
            Nothing was imported. Try a CSV or XLSX export from your bank, or another PDF.
          </p>
          <Link href={importHref} className={buttonVariants({ variant: "default" })}>
            Upload another file
          </Link>
        </section>
      </div>
    );

  if (review.status === "done") {
    // D-153: when several were uploaded together, the next one waiting, in the order they were uploaded.
    const waiting = (await listUnfinishedImports(getDb(), user.id)).filter((i) => i.status === "review");
    const next = waiting.at(-1);
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
        {header}
        <ImportStepper current="Done" />
        <section
          role="status"
          className="flex flex-col items-center gap-3 rounded-xl border px-6 py-12 text-center"
        >
          <CircleCheckIcon aria-hidden className="size-8 text-success" />
          <h2 className="text-lg font-semibold">
            {review.imported} {review.imported === 1 ? "transaction" : "transactions"} imported
          </h2>
          {review.transfers > 0 ? (
            <p className="text-sm text-muted-foreground">
              {review.transfers} {review.transfers === 1 ? "was" : "were"} recorded as{" "}
              {review.transfers === 1 ? "a transfer" : "transfers"} between your accounts.
            </p>
          ) : null}
          {review.skipped > 0 ? (
            <p className="text-sm text-muted-foreground">
              {review.skipped} {review.skipped === 1 ? "was" : "were"} already in the account and skipped.
            </p>
          ) : null}
          {inSetup ? (
            <p className="max-w-md text-sm text-muted-foreground">
              The accounts, payors and providers it found are waiting in the next setup steps.
            </p>
          ) : (
            <p className="max-w-md text-sm text-muted-foreground">
              Those that match a budget item were allocated. The rest wait in Needs review.
            </p>
          )}
          {next ? (
            <p className="text-sm">
              {waiting.length} more {waiting.length === 1 ? "import is" : "imports are"} ready to review.
            </p>
          ) : null}
          <div className="flex flex-wrap justify-center gap-2">
            {next ? (
              <Link href={`/import/${next.id}`} className={buttonVariants({ variant: "default" })}>
                Review next
              </Link>
            ) : null}
            {inSetup ? (
              <Link
                href="/onboarding/import"
                className={buttonVariants({ variant: next ? "outline" : "default" })}
              >
                Back to setup
              </Link>
            ) : (
              <Link
                href="/transactions?tab=review"
                className={buttonVariants({ variant: next ? "outline" : "default" })}
              >
                Go to Needs review
              </Link>
            )}
            <Link href={importHref} className={buttonVariants({ variant: "outline" })}>
              Import another
            </Link>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      {header}
      <ImportStepper current="Review" />
      <ImportReviewForm
        review={review}
        locale={locale}
        payorCategories={payorCategories.map((value) => ({ value, label: PAYOR_CATEGORY_LABELS[value] }))}
        providerCategories={providerCategories.map((value) => ({ value, label: CATEGORY_LABELS[value] }))}
        confirm={confirmImportAction}
        discard={discardImportAction}
      />
    </div>
  );
}
