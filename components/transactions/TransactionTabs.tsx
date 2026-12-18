import Link from "next/link";
import type { ReactNode } from "react";
import { transactionTabLabels, transactionTabs, type TransactionTab } from "@/lib/domain/transactions";
import { cn } from "@/lib/utils";

// S-12 tabs (spec §5.4): All · Needs review · Pending, each with its count. Plain links, so the tab is in
// the URL like the other list state (AC-12.5).
export function TransactionTabs({
  current,
  counts,
}: {
  current: TransactionTab;
  counts: Record<TransactionTab, number>;
}): ReactNode {
  return (
    <nav aria-label="Transaction views" className="flex gap-1 overflow-x-auto border-b">
      {transactionTabs.map((tab) => (
        <Link
          key={tab}
          href={tab === "all" ? "/transactions" : `/transactions?tab=${tab}`}
          aria-current={tab === current ? "page" : undefined}
          className={cn(
            "-mb-px flex shrink-0 items-center gap-2 border-b-2 px-3 py-2 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
            tab === current
              ? "border-primary text-foreground"
              : "border-transparent text-muted-foreground hover:text-foreground",
          )}
        >
          {transactionTabLabels[tab]}
          <span className="rounded-full bg-secondary px-1.5 text-xs tabular-nums text-secondary-foreground">
            {counts[tab]}
          </span>
        </Link>
      ))}
    </nav>
  );
}
