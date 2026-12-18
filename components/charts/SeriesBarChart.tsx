"use client";

import type { ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { compactMoney, percent } from "@/components/charts/format";
import { cn } from "@/lib/utils";

export type SeriesColor = "chart-1" | "chart-2" | "chart-3" | "chart-plan";
export type Series = { key: string; label: string; color: SeriesColor };

type SeriesBarChartProps = {
  data: ({ label: string } & Record<string, number | string>)[];
  series: Series[];
  // "columns": categories along the bottom (months); "bars": categories down the side (long names).
  layout?: "columns" | "bars";
  format: "money" | "percent";
  currency: string;
  locale: string;
  // What the chart shows, for screen readers; the table under it has the numbers.
  title: string;
  describedBy?: string;
  className?: string;
};

// D-108: bar charts on shadcn Charts (Recharts). Thin bars with a 2px gap and rounded data ends, a recessive
// grid, a hover tooltip with full amounts, and a legend whenever there are two series (dataviz rules).
export function SeriesBarChart({
  data,
  series,
  layout = "columns",
  format,
  currency,
  locale,
  title,
  describedBy,
  className,
}: SeriesBarChartProps): ReactNode {
  const config = Object.fromEntries(
    series.map((s) => [s.key, { label: s.label, color: `var(--${s.color})` }]),
  ) satisfies ChartConfig;
  const full = (value: number) =>
    format === "money"
      ? new Intl.NumberFormat(locale, { style: "currency", currency }).format(value)
      : percent(value, locale);
  const short = (value: number) =>
    format === "money" ? compactMoney(value, currency, locale) : percent(value, locale);
  const bars = layout === "bars";
  const height = bars ? Math.max(160, data.length * series.length * 22 + 60) : undefined;

  return (
    <figure role="group" aria-label={title} aria-describedby={describedBy} className="m-0">
      <ChartContainer
        config={config}
        className={cn(bars ? "aspect-auto w-full" : "aspect-auto h-64 w-full sm:h-72", className)}
        style={height ? { height } : undefined}
      >
        <BarChart
          accessibilityLayer
          data={data}
          layout={bars ? "vertical" : "horizontal"}
          barGap={2}
          barCategoryGap="24%"
          margin={{ left: 4, right: 12, top: 8 }}
        >
          <CartesianGrid vertical={bars} horizontal={!bars} />
          {bars ? (
            <>
              <XAxis type="number" tickLine={false} axisLine={false} tickFormatter={short} />
              <YAxis
                type="category"
                dataKey="label"
                tickLine={false}
                axisLine={false}
                width={128}
                tickFormatter={(value: string) => (value.length > 18 ? `${value.slice(0, 17)}…` : value)}
              />
            </>
          ) : (
            <>
              <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} minTickGap={8} />
              <YAxis tickLine={false} axisLine={false} width={56} tickFormatter={short} />
            </>
          )}
          <ChartTooltip
            cursor={{ fillOpacity: 0.4 }}
            content={
              <ChartTooltipContent
                formatter={(value, name) => (
                  <span className="flex w-full justify-between gap-4">
                    <span className="text-muted-foreground">
                      {config[String(name)]?.label ?? String(name)}
                    </span>
                    <span className="font-medium text-foreground tabular-nums">{full(Number(value))}</span>
                  </span>
                )}
              />
            }
          />
          {series.length > 1 ? ( // Series order, not alphabetical (Recharts 3 sorts legends by name by default).
            <ChartLegend itemSorter={null} content={<ChartLegendContent />} />
          ) : null}
          {series.map((s) => (
            <Bar
              key={s.key}
              dataKey={s.key}
              fill={`var(--color-${s.key})`}
              radius={bars ? [0, 4, 4, 0] : [4, 4, 0, 0]}
              maxBarSize={bars ? 18 : 28}
            />
          ))}
        </BarChart>
      </ChartContainer>
    </figure>
  );
}
