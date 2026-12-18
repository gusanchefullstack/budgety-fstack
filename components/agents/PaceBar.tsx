import type { ReactNode } from "react";
import type { FindingLevel } from "@/lib/domain/agentViews";
import { cn } from "@/lib/utils";

export const levelLabels: Record<FindingLevel, string> = {
  on_track: "On track",
  ahead: "Ahead of time",
  over: "Over plan",
  behind: "Behind",
};

const fill: Record<FindingLevel, string> = {
  on_track: "bg-primary",
  ahead: "bg-warning",
  over: "bg-warning",
  behind: "bg-chart-3",
};

const pct = (share: number) => `${Math.round(share * 100)}%`;

// AC-23.1 "execution vs plan in money and time": the bar is the share of the plan used (or received), the
// tick is the share of the period gone. A bar past the tick is spending ahead of time.
export function PaceBar({
  spentShare,
  elapsedShare,
  level,
  label,
}: {
  spentShare: number;
  elapsedShare: number;
  level: FindingLevel;
  label: string;
}): ReactNode {
  const width = Math.min(1, Math.max(0, spentShare));
  return (
    <div className="flex flex-col gap-1">
      <div
        role="img"
        aria-label={`${label}: ${pct(spentShare)} of plan with ${pct(elapsedShare)} of the period gone`}
        className="relative h-2 w-full rounded-full bg-muted"
      >
        <div className={cn("h-2 rounded-full", fill[level])} style={{ width: `${width * 100}%` }} />
        <div
          aria-hidden
          className="absolute -top-1 h-4 w-0.5 rounded-full bg-foreground"
          style={{ left: `calc(${Math.min(1, elapsedShare) * 100}% - 1px)` }}
        />
      </div>
      <div className="flex justify-between text-xs text-muted-foreground tabular-nums">
        <span>{pct(spentShare)} of plan</span>
        <span>{pct(elapsedShare)} of period</span>
      </div>
    </div>
  );
}

export function LevelChip({ level }: { level: FindingLevel }): ReactNode {
  return (
    <span
      className={cn(
        "shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium",
        level === "on_track" && "border-primary/30 bg-primary/10 text-primary",
        (level === "ahead" || level === "over") && "border-warning/40 bg-warning/10 text-warning",
        level === "behind" && "border-chart-3/40 bg-chart-3/10 text-foreground",
      )}
    >
      {levelLabels[level]}
    </span>
  );
}
