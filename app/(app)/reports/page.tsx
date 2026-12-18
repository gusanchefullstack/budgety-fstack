import Link from "next/link";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { DownloadIcon, FileBarChartIcon } from "lucide-react";
import { requireAppUser } from "@/lib/auth/session";
import { requestLocale } from "@/lib/i18n/locale";
import { formatDate, todayIn } from "@/lib/domain/dates";
import { getDb } from "@/lib/data/db";
import { reportInput } from "@/lib/data/reports";
import { buildReport, isReportId, REPORTS, reportIds, type ReportId } from "@/lib/domain/reports";
import { ReportFilters } from "@/components/reports/ReportFilters";
import { ReportView } from "@/components/reports/ReportView";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata = { title: "Reports · Budgety" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

// S-21 (F-22, D-109, D-111): one page, a picker for R1–R7, and budget/date filters in the URL (AC-22.1).
export default async function ReportsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}): Promise<ReactNode> {
  const { user, profile } = await requireAppUser();
  const raw = await searchParams;
  const params = Object.fromEntries(
    Object.entries(raw).flatMap(([key, value]) => (typeof value === "string" ? [[key, value]] : [])),
  );
  const locale = await requestLocale();
  const id: ReportId = isReportId(params.report) ? params.report : "r1";
  const loaded = await reportInput(getDb(), user.id, todayIn(profile.timezone), {
    budget: params.budget,
    from: params.from,
    to: params.to,
  });
  // Someone else's budget (or one that no longer exists) is simply not found.
  if (!loaded && params.budget) notFound();
  if (!loaded)
    return (
      <section className="flex flex-col items-center gap-4 rounded-lg border border-dashed p-10 text-center">
        <FileBarChartIcon aria-hidden className="size-10 text-muted-foreground" />
        <h1 className="text-2xl font-semibold">Reports</h1>
        <p className="max-w-md text-sm text-muted-foreground">
          Reports read a budget and its transactions. Create a budget to see them.
        </p>
        <Link href="/budgets/new" className={buttonVariants()}>
          Create a budget
        </Link>
      </section>
    );
  const { input, budgets } = loaded;
  const budget = input.budget;
  const range = input.range;
  const report = buildReport(id, input);
  const query = (changes: Record<string, string>) =>
    new URLSearchParams({ ...params, ...changes }).toString();

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold">Reports</h1>
          <p className="text-sm text-muted-foreground">
            {budget.name} · {formatDate(range.from, locale)} – {formatDate(range.to, locale)} ·{" "}
            {budget.baseCurrency}
          </p>
        </div>
        <a
          href={`/api/reports/${id}/pdf?${query({ budget: budget.id, from: range.from, to: range.to })}`}
          className={cn(buttonVariants({ variant: "outline" }), "self-start")}
          download
        >
          <DownloadIcon aria-hidden />
          Export PDF
        </a>
      </div>

      <nav aria-label="Reports" className="-mx-1 overflow-x-auto px-1 pb-1">
        <ul className="flex gap-2 lg:flex-wrap">
          {reportIds.map((rid) => (
            <li key={rid}>
              <Link
                href={`/reports?${query({ report: rid })}`}
                aria-current={rid === id ? "page" : undefined}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-sm whitespace-nowrap transition-colors hover:bg-muted",
                  rid === id && "border-primary bg-primary text-primary-foreground hover:bg-primary/90",
                )}
              >
                <span className="text-xs font-medium">{REPORTS[rid].code}</span>
                {REPORTS[rid].title}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <ReportFilters params={params} budgets={budgets} budgetId={budget.id} from={range.from} to={range.to} />

      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold">
          {REPORTS[id].code} · {REPORTS[id].title}
        </h2>
        <p className="text-sm text-muted-foreground">{REPORTS[id].description}</p>
      </div>

      <ReportView report={report} currency={budget.baseCurrency} locale={locale} />
    </section>
  );
}
