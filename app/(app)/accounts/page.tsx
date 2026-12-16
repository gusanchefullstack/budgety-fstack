import type { ReactNode } from "react";
import { ComingSoon } from "@/components/common/ComingSoon";

export default function AccountsPage(): ReactNode {
  return (
    <ComingSoon
      title="Accounts"
      description="Manage your bank accounts, cards and wallets."
      phase="phase 3"
    />
  );
}
