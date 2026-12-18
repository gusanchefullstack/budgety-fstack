import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type AdvisorTab = "advice" | "offers";

// S-24 tabs: Advice (AG-05) · Offers (AG-06, P9). Links, so the tab is in the URL.
export function AdvisorTabs({ current }: { current: AdvisorTab }): ReactNode {
  const tabs: { id: AdvisorTab; label: string; href: string }[] = [
    { id: "advice", label: "Advice", href: "/advisor" },
    { id: "offers", label: "Offers", href: "/advisor?tab=offers" },
  ];
  return (
    <nav aria-label="Advisor views" className="flex gap-1 border-b">
      {tabs.map((tab) => (
        <Link
          key={tab.id}
          href={tab.href}
          aria-current={tab.id === current ? "page" : undefined}
          className={cn(
            "-mb-px border-b-2 px-3 py-2 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
            tab.id === current
              ? "border-primary text-foreground"
              : "border-transparent text-muted-foreground hover:text-foreground",
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
