import type { ReactNode } from "react";
import { ComingSoon } from "@/components/common/ComingSoon";

export default function TransactionsPage(): ReactNode {
  return (
    <ComingSoon
      title="Transactions"
      description="Record, review and allocate transactions."
      phase="phase 5"
    />
  );
}
