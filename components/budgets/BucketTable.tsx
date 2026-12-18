import Link from "next/link";
import type { ReactNode } from "react";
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

const statusTone: Record<BucketStatus, string> = {
  upcoming: "text-muted-foreground",
  current: "border-primary/30 bg-primary/10 text-primary",
  met: "text-muted-foreground",
  over: "border-destructive/30 bg-destructive/10 text-destructive",
  short: "border-warning/40 bg-warning/10 text-warning",
};

type BucketTableProps = {
  buckets: BucketView[];
  kind: CategoryKind;
  currency: string;
  locale: string;
  today: IsoDate;
  caption: string;
};

// S-11: one row per bucket (AC-13.13): period, expected amount and date, real amount and date, status.
export function BucketTable({
  buckets,
  kind,
  currency,
  locale,
  today,
  caption,
}: BucketTableProps): ReactNode {
  const money = (amount: string) => formatMoney(amount, currency, locale);
  const date = (value: IsoDate | null) => (value ? formatDate(value, locale) : "—");
  const short = (value: IsoDate) =>
    formatDate(value, locale, { dateStyle: undefined, month: "short", day: "numeric" });

  // Focusable so keyboard users can scroll it sideways on a phone (axe scrollable-region-focusable).
  return (
    <div
      className="overflow-x-auto rounded-md focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      tabIndex={0}
      role="region"
      aria-label={`${caption} table`}
    >
      <table className="w-full min-w-[34rem] text-sm" data-testid="bucket-table">
        <caption className="sr-only">{caption}</caption>
        <thead className="text-left text-xs text-muted-foreground">
          <tr className="border-b">
            <th scope="col" className="py-2 pr-3 font-medium">
              Period
            </th>
            <th scope="col" className="py-2 pr-3 text-right font-medium">
              Expected
            </th>
            <th scope="col" className="py-2 pr-3 font-medium">
              Due
            </th>
            <th scope="col" className="py-2 pr-3 text-right font-medium">
              Real
            </th>
            <th scope="col" className="py-2 pr-3 font-medium">
              Last paid
            </th>
            <th scope="col" className="py-2 font-medium">
              Status
            </th>
          </tr>
        </thead>
        <tbody>
          {buckets.map((bucket) => {
            const status = bucketStatus(bucket, kind, today);
            return (
              <tr key={bucket.id} className="border-b last:border-0" data-testid="bucket-row">
                <td className="py-2 pr-3 whitespace-nowrap">
                  {bucket.periodStart === bucket.periodEnd
                    ? date(bucket.periodStart)
                    : `${short(bucket.periodStart)} – ${date(bucket.periodEnd)}`}
                </td>
                <td className="py-2 pr-3 text-right tabular-nums" data-testid="bucket-expected">
                  {money(bucket.expectedAmount)}
                </td>
                <td className="py-2 pr-3 whitespace-nowrap">{date(bucket.expectedDate)}</td>
                <td className="py-2 pr-3 text-right tabular-nums">
                  {Number(bucket.realAmount) !== 0 ? (
                    <Link
                      href={`/transactions?bucket=${bucket.id}`}
                      className="text-primary underline-offset-4 hover:underline"
                      aria-label={`${money(bucket.realAmount)}: see the transactions`}
                    >
                      {money(bucket.realAmount)}
                    </Link>
                  ) : status === "upcoming" ? (
                    "—"
                  ) : (
                    money(bucket.realAmount)
                  )}
                </td>
                <td className="py-2 pr-3 whitespace-nowrap">{date(bucket.realDate)}</td>
                <td className="py-2">
                  <span className={cn("rounded-full border px-2 py-0.5 text-xs", statusTone[status])}>
                    {bucketStatusLabels[status]}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
