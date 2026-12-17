import type { ReactNode } from "react";
import { budgetStatusLabels, type BudgetStatus } from "@/lib/domain/budgets";
import { cn } from "@/lib/utils";

const tone: Record<BudgetStatus, string> = {
  active: "border-primary/30 bg-primary/10 text-primary",
  draft: "border-warning/40 bg-warning/10 text-warning",
  closed: "text-muted-foreground",
};

export function BudgetStatusBadge({ status }: { status: BudgetStatus }): ReactNode {
  return (
    <span
      data-testid="budget-status"
      className={cn("shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium", tone[status])}
    >
      {budgetStatusLabels[status]}
    </span>
  );
}
