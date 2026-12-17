import type { ReactNode } from "react";
import { statusLabel, type TransactionView } from "@/lib/domain/transactions";
import { cn } from "@/lib/utils";

// S-12 status chip per row (spec §5.4): Allocated, Needs review, Unallocated, Confirmed (transfers), Pending.
export function TransactionStatusChip({
  tx,
}: {
  tx: Pick<TransactionView, "status" | "needsReview" | "type">;
}): ReactNode {
  const label = statusLabel(tx);
  const tone =
    label === "Allocated"
      ? "border-primary/30 bg-primary/10 text-primary"
      : label === "Needs review" || label === "Pending"
        ? "border-warning/40 bg-warning/10 text-warning"
        : "text-muted-foreground";
  return (
    <span
      data-testid="transaction-status"
      className={cn("shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium", tone)}
    >
      {label}
    </span>
  );
}
