import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type ProgressBarProps = { value: number; max: number; label: string; tone?: "primary" | "warning" };

export function ProgressBar({ value, max, label, tone = "primary" }: ProgressBarProps): ReactNode {
  const percent = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      className="h-2 w-full rounded-full bg-muted"
    >
      <div
        className={cn("h-2 rounded-full", tone === "primary" ? "bg-primary" : "bg-warning")}
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}
