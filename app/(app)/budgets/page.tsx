import type { ReactNode } from "react";
import { ComingSoon } from "@/components/common/ComingSoon";

export default function BudgetsPage(): ReactNode {
  return (
    <ComingSoon
      title="Budgets"
      description="Create and manage budgets with goals and buckets."
      phase="phase 4"
    />
  );
}
