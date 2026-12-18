"use client";

import { useState, type ReactNode } from "react";
import type { BucketExecution } from "@/lib/domain/reports";
import { formatDate } from "@/lib/domain/dates";
import { formatMoney } from "@/lib/domain/entities";
import { percent } from "@/components/charts/format";
import { accuracyStep, bucketLabel, cellStyle, timingText } from "@/components/reports/bucketScale";
import { cn } from "@/lib/utils";

type BucketStripProps = { buckets: BucketExecution[]; currency: string; locale: string };

export function BucketStrip({ buckets, currency, locale }: BucketStripProps): ReactNode {
  const [active, setActive] = useState<number | null>(null);
  const money = (a: string) => formatMoney(a, currency, locale);
  const shown = active === null ? null : buckets[active];
  const first = buckets[0];
  const last = buckets[buckets.length - 1];

  return (
    <div className="relative flex flex-col gap-1" onMouseLeave={() => setActive(null)}>
      <div
        aria-hidden
        className="grid gap-0.5"
        style={{
          gridTemplateColumns: `repeat(${buckets.length}, minmax(0, 1fr))`,
          maxWidth: buckets.length * 40,
        }}
        data-testid="bucket-strip"
      >
        {buckets.map((b, i) => (
          <span
            key={b.id}
            onMouseEnter={() => setActive(i)}
            data-tone={accuracyStep(b.accuracy).tone}
            className={cn(
              "h-7 rounded-[4px] transition-[outline]",
              b.notDue && "border border-dashed border-muted-foreground/50",
              !b.notDue && b.accuracy === null && "bg-muted",
              active === i && "outline-2 outline-offset-1 outline-foreground",
            )}
            style={cellStyle(b.accuracy)}
          />
        ))}
      </div>
      {first && last ? (
        <div
          aria-hidden
          className="flex justify-between text-[11px] text-muted-foreground"
          style={{ maxWidth: buckets.length * 40 }}
        >
          <span>{bucketLabel(first, locale).replace(/ \d{4}$/, "")}</span>
          {buckets.length > 1 ? <span>{bucketLabel(last, locale).replace(/ \d{4}$/, "")}</span> : null}
        </div>
      ) : null}
      {shown ? (
        <div
          role="tooltip"
          className="pointer-events-none absolute bottom-full z-10 mb-2 w-60 rounded-lg border bg-popover p-3 text-xs text-popover-foreground shadow-md"
          style={{
            left: `clamp(0px, calc(${((active ?? 0) + 0.5) / buckets.length} * min(100%, ${buckets.length * 40}px) - 7.5rem), calc(100% - 15rem))`,
          }}
        >
          <p className="mb-1.5 font-medium">{bucketLabel(shown, locale)}</p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
            <dt className="text-muted-foreground">Expected</dt>
            <dd className="text-right tabular-nums">
              {money(shown.expected)}
              {shown.expectedDate
                ? ` · ${formatDate(shown.expectedDate, locale, { dateStyle: undefined, month: "short", day: "numeric" })}`
                : ""}
            </dd>
            <dt className="text-muted-foreground">Real</dt>
            <dd className="text-right tabular-nums">
              {money(shown.real)}
              {shown.realDate
                ? ` · ${formatDate(shown.realDate, locale, { dateStyle: undefined, month: "short", day: "numeric" })}`
                : ""}
            </dd>
            <dt className="text-muted-foreground">Amount</dt>
            <dd className="text-right tabular-nums">
              {shown.notDue
                ? "Not due yet"
                : shown.accuracy === null
                  ? "Nothing planned"
                  : percent(shown.accuracy, locale, true)}
            </dd>
            <dt className="text-muted-foreground">Timing</dt>
            <dd className="text-right">{timingText(shown.timingDays)}</dd>
          </dl>
        </div>
      ) : null}
    </div>
  );
}

// The key, once above the strips. "Nothing planned" (a muted cell) only shows when some bucket has it.
export function BucketLegend({ unplanned = false }: { unplanned?: boolean }): ReactNode {
  const swatch = (accuracy: number | null, label?: string) => (
    <span
      className={cn(
        "inline-block h-3.5 w-5 rounded-[3px]",
        accuracy === null && "border border-dashed border-muted-foreground/50",
      )}
      style={cellStyle(accuracy)}
      title={label}
    />
  );
  return (
    <div
      className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground"
      data-testid="bucket-legend"
    >
      <span className="flex items-center gap-1.5">
        Less than expected
        <span className="flex gap-0.5" aria-hidden>
          {swatch(-0.3)}
          {swatch(-0.15)}
          {swatch(-0.05)}
        </span>
      </span>
      <span className="flex items-center gap-1.5">
        <span aria-hidden>{swatch(0)}</span>
        On plan (±2%)
      </span>
      <span className="flex items-center gap-1.5">
        <span className="flex gap-0.5" aria-hidden>
          {swatch(0.05)}
          {swatch(0.15)}
          {swatch(0.3)}
        </span>
        More than expected
      </span>
      <span className="flex items-center gap-1.5">
        <span aria-hidden>{swatch(null)}</span>
        Not due yet
      </span>
      {unplanned ? (
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="inline-block h-3.5 w-5 rounded-[3px] bg-muted" />
          Nothing planned
        </span>
      ) : null}
    </div>
  );
}
