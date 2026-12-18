"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { BarChart3Icon, TableIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  bucketStatus,
  bucketStatusLabels,
  type BucketStatus,
  type BucketView,
} from "@/lib/domain/budgetModel";
import type { CategoryKind } from "@/lib/domain/budgets";
import { formatDate, type IsoDate } from "@/lib/domain/dates";
import { formatMoney } from "@/lib/domain/entities";
import { cn } from "@/lib/utils";
import { BucketTable } from "./BucketTable";

type BucketTimelineProps = {
  buckets: BucketView[];
  kind: CategoryKind;
  currency: string;
  locale: string;
  today: IsoDate;
  caption: string;
};

// Real-amount bar color by status (marks only; text stays in text tokens).
const realTone: Record<BucketStatus, string> = {
  upcoming: "bg-transparent",
  current: "bg-primary/60",
  met: "bg-primary",
  over: "bg-destructive",
  short: "bg-warning",
};

const PLOT_HEIGHT = 112;

// The axis top: the largest value rounded up to 1, 2, 2.5 or 5 × a power of ten, so bars keep headroom.
function niceMax(value: number): number {
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 2.5, 5, 10].find((m) => m * power >= value * 1.05) ?? 10;
  return step * power;
}

function compact(amount: number, currency: string, locale: string): string {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(amount);
}

// S-11 bucket view (D-091): one column per bucket along the item's range. A wide grey bar is the
// expected amount; the narrower bar in front is the real amount, colored by status. Tapping, hovering
// or focusing a column shows its numbers below; "Show table" switches to the full table.
// A future bucket shows "—", unless something dated ahead is already allocated to it (D-092: the numbers match
// its transactions).
function noRealYet(bucket: { realAmount: string }, status: BucketStatus): boolean {
  return status === "upcoming" && Number(bucket.realAmount) === 0;
}

export function BucketTimeline(props: BucketTimelineProps): ReactNode {
  const { buckets, kind, currency, locale, today, caption } = props;
  const [asTable, setAsTable] = useState(false);
  const statuses = buckets.map((bucket) => bucketStatus(bucket, kind, today));
  const currentIndex = statuses.indexOf("current");
  const [selected, setSelected] = useState(currentIndex >= 0 ? currentIndex : 0);

  if (asTable) {
    return (
      <div className="flex flex-col gap-2">
        <BucketTable {...props} />
        <Button variant="ghost" size="sm" className="self-start" onClick={() => setAsTable(false)}>
          <BarChart3Icon aria-hidden />
          Show chart
        </Button>
      </div>
    );
  }

  const max = niceMax(
    Math.max(1, ...buckets.flatMap((bucket) => [Number(bucket.expectedAmount), Number(bucket.realAmount)])),
  );
  const height = (amount: string) => Math.round((Number(amount) / max) * PLOT_HEIGHT);
  const money = (amount: string) => formatMoney(amount, currency, locale);
  const date = (value: IsoDate) => formatDate(value, locale);
  const month = (value: IsoDate) => formatDate(value, locale, { dateStyle: undefined, month: "short" });
  const period = (bucket: BucketView) =>
    bucket.periodStart === bucket.periodEnd
      ? date(bucket.periodStart)
      : `${formatDate(bucket.periodStart, locale, { dateStyle: undefined, month: "short", day: "numeric" })} – ${date(bucket.periodEnd)}`;
  const todayAt = buckets.findIndex((bucket) => bucket.periodStart <= today && today <= bucket.periodEnd);
  const shown = buckets[selected];
  const shownStatus = statuses[selected];
  const offPlan = kind === "expense" ? "over" : "short";

  if (buckets.length === 1 && shown && shownStatus) {
    const expected = Number(shown.expectedAmount);
    const real = shownStatus === "upcoming" ? 0 : Number(shown.realAmount);
    const scale = Math.max(expected, real, 1);
    return (
      <figure className="flex flex-col gap-2" data-testid="bucket-timeline">
        <figcaption className="sr-only">{caption}</figcaption>
        <div
          className="relative h-3 w-full rounded-full bg-muted-foreground/20"
          role="img"
          aria-label={`${period(shown)}: expected ${money(shown.expectedAmount)}, real ${money(shown.realAmount)}, ${bucketStatusLabels[shownStatus]}`}
        >
          <span
            className={cn("absolute inset-y-0 left-0 rounded-full", realTone[shownStatus])}
            style={{ width: `${(real / scale) * 100}%` }}
          />
        </div>
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm" data-testid="bucket-readout">
          <span className="font-medium">{period(shown)}</span>
          <span>
            <span className="text-muted-foreground">Expected </span>
            <span className="tabular-nums">{money(shown.expectedAmount)}</span>
            {shown.expectedDate ? (
              <span className="text-muted-foreground"> · due {date(shown.expectedDate)}</span>
            ) : null}
          </span>
          <span>
            <span className="text-muted-foreground">Real </span>
            <span className="tabular-nums">
              {noRealYet(shown, shownStatus) ? "—" : money(shown.realAmount)}
            </span>
          </span>
          <span className="text-muted-foreground">{bucketStatusLabels[shownStatus]}</span>
          <Link
            href={`/transactions?bucket=${shown.id}`}
            className="text-primary underline-offset-4 hover:underline"
            data-testid="bucket-transactions"
          >
            See its transactions
          </Link>
        </div>
      </figure>
    );
  }

  return (
    <figure className="flex flex-col gap-3" data-testid="bucket-timeline">
      <figcaption className="sr-only">{caption}</figcaption>
      <div className="flex items-start gap-2">
        <div
          className="flex flex-col justify-between text-right text-[0.7rem] text-muted-foreground tabular-nums"
          style={{ height: PLOT_HEIGHT }}
          aria-hidden
        >
          <span>{compact(max, currency, locale)}</span>
          <span>{compact(0, currency, locale)}</span>
        </div>
        <div className="min-w-0 flex-1">
          <div
            className="relative flex items-end gap-0.5 border-b border-t border-border/60"
            style={{ height: PLOT_HEIGHT }}
            role="group"
            aria-label={`${caption}: ${buckets.length} buckets`}
          >
            {buckets.map((bucket, index) => {
              const status = statuses[index] ?? "upcoming";
              const label = `${period(bucket)}: expected ${money(bucket.expectedAmount)}${
                noRealYet(bucket, status) ? "" : `, real ${money(bucket.realAmount)}`
              }, ${bucketStatusLabels[status]}`;
              return (
                <button
                  key={bucket.id}
                  type="button"
                  aria-label={label}
                  aria-pressed={index === selected}
                  data-testid="bucket-column"
                  data-status={status}
                  onClick={() => setSelected(index)}
                  onMouseEnter={() => setSelected(index)}
                  onFocus={() => setSelected(index)}
                  className={cn(
                    "group relative flex h-full min-w-0 flex-1 items-end justify-center rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
                    index === selected && "bg-accent/60",
                  )}
                >
                  <span
                    className="relative flex w-full max-w-6 items-end justify-center rounded-t-[4px] bg-muted-foreground/20"
                    style={{ height: height(bucket.expectedAmount) }}
                  />
                  {status !== "upcoming" && Number(bucket.realAmount) > 0 ? (
                    <span
                      className={cn("absolute bottom-0 w-[55%] max-w-3.5 rounded-t-[4px]", realTone[status])}
                      style={{ height: height(bucket.realAmount) }}
                    />
                  ) : null}
                </button>
              );
            })}
            {todayAt >= 0 ? (
              <span
                aria-hidden
                className="pointer-events-none absolute top-0 bottom-0 border-l-[1.5px] border-dashed border-muted-foreground"
                style={{ left: `${((todayAt + 0.5) / buckets.length) * 100}%` }}
              >
                <span className="absolute -top-0.5 left-1 text-[0.65rem] text-muted-foreground">Today</span>
              </span>
            ) : null}
          </div>
          <div className="flex gap-0.5 pt-1 text-[0.65rem] text-muted-foreground" aria-hidden>
            {buckets.map((bucket, index) => {
              const monthChanged =
                index === 0 || buckets[index - 1]?.periodStart.slice(0, 7) !== bucket.periodStart.slice(0, 7);
              // Up to 14 columns: every month. Longer (weekly, biweekly): the first column of each quarter.
              const dense = buckets.length > 14;
              const label =
                monthChanged &&
                (!dense || index === 0 || (Number(bucket.periodStart.slice(5, 7)) - 1) % 3 === 0);
              return (
                <span
                  key={bucket.id}
                  className={cn("min-w-0 flex-1 whitespace-nowrap", dense ? "text-left" : "text-center")}
                >
                  {label ? month(bucket.periodStart) : ""}
                </span>
              );
            })}
          </div>
        </div>
      </div>

      {shown && shownStatus ? (
        <div
          aria-live="polite"
          className="flex flex-wrap items-baseline gap-x-4 gap-y-1 rounded-lg border px-3 py-2 text-sm"
          data-testid="bucket-readout"
        >
          <span className="font-medium">{period(shown)}</span>
          <span>
            <span className="text-muted-foreground">Expected </span>
            <span className="tabular-nums">{money(shown.expectedAmount)}</span>
            {shown.expectedDate ? (
              <span className="text-muted-foreground"> · due {date(shown.expectedDate)}</span>
            ) : null}
          </span>
          <span>
            <span className="text-muted-foreground">Real </span>
            <span className="tabular-nums">
              {noRealYet(shown, shownStatus) ? "—" : money(shown.realAmount)}
            </span>
            {shown.realDate ? (
              <span className="text-muted-foreground"> · last paid {date(shown.realDate)}</span>
            ) : null}
          </span>
          <span className="flex items-center gap-1.5">
            <span
              aria-hidden
              className={cn(
                "size-2 rounded-full",
                shownStatus === "upcoming" ? "bg-muted-foreground/40" : realTone[shownStatus],
              )}
            />
            {bucketStatusLabels[shownStatus]}
          </span>
          <Link
            href={`/transactions?bucket=${shown.id}`}
            className="text-primary underline-offset-4 hover:underline"
            data-testid="bucket-transactions"
          >
            See its transactions
          </Link>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="h-3 w-2.5 rounded-t-[3px] bg-muted-foreground/20" />
          Expected
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="h-3 w-1.5 rounded-t-[3px] bg-primary" />
          Real, on plan
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden className={cn("h-3 w-1.5 rounded-t-[3px]", realTone[offPlan])} />
          Real, {bucketStatusLabels[offPlan].toLowerCase()}
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="h-3 w-1.5 rounded-t-[3px] bg-primary/60" />
          So far this period
        </span>
        <Button variant="ghost" size="sm" className="ml-auto" onClick={() => setAsTable(true)}>
          <TableIcon aria-hidden />
          Show table
        </Button>
      </div>
    </figure>
  );
}
