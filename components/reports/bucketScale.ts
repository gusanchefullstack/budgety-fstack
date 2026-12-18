import type { CSSProperties } from "react";
import type { BucketExecution } from "@/lib/domain/reports";
import { formatDate } from "@/lib/domain/dates";
import { monthLabel } from "@/components/charts/format";

// R2 (AC-22.4) as a strip: one cell per bucket, coloured by amount accuracy on a diverging scale (dataviz):
// blue = less than expected, grey = on plan (within 2%), orange = more; the stronger, the further off. A
// dashed cell isn't due yet. Hover shows the bucket; the table under each item has every number.
export const ON_PLAN = 0.02;

export function accuracyStep(accuracy: number | null): {
  tone: "less" | "more" | "even" | "due";
  step: 0 | 1 | 2 | 3;
} {
  if (accuracy === null) return { tone: "due", step: 0 };
  const off = Math.abs(accuracy);
  if (off <= ON_PLAN) return { tone: "even", step: 0 };
  const step = off <= 0.1 ? 1 : off <= 0.25 ? 2 : 3;
  return { tone: accuracy < 0 ? "less" : "more", step };
}

const MIX = { 0: 0, 1: 35, 2: 65, 3: 100 } as const;

export function cellStyle(accuracy: number | null): CSSProperties {
  const { tone, step } = accuracyStep(accuracy);
  if (tone === "due") return {};
  if (tone === "even") return { background: "var(--chart-plan)" };
  const hue = tone === "less" ? "var(--chart-3)" : "var(--chart-2)";
  return { background: step === 3 ? hue : `color-mix(in oklch, ${hue} ${MIX[step]}%, var(--card))` };
}

export function timingText(days: number | null): string {
  if (days === null) return "—";
  if (days === 0) return "On time";
  const n = Math.abs(days);
  return `${n} ${n === 1 ? "day" : "days"} ${days < 0 ? "early" : "late"}`;
}

export function bucketLabel(b: Pick<BucketExecution, "periodStart" | "periodEnd">, locale: string): string {
  const sameMonth = b.periodStart.slice(0, 7) === b.periodEnd.slice(0, 7);
  return sameMonth && b.periodStart.endsWith("-01")
    ? monthLabel(b.periodStart.slice(0, 7), locale, "long")
    : `${formatDate(b.periodStart, locale)} – ${formatDate(b.periodEnd, locale)}`;
}
