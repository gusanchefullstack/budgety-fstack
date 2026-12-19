"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { navIcons } from "@/components/layout/navIcons";
import { cn } from "@/lib/utils";
import { isActivePath, type NavItem } from "@/lib/navigation";

type NavLinksProps = {
  items: readonly NavItem[];
  orientation: "horizontal" | "vertical";
  onNavigate?: () => void;
};

export function NavLinks({ items, orientation, onNavigate }: NavLinksProps): ReactNode {
  const pathname = usePathname();
  return (
    <ul className={cn("flex gap-1", orientation === "vertical" ? "flex-col" : "items-center")}>
      {items.map((item) => {
        const active = isActivePath(pathname, item.href);
        const Icon = navIcons[item.href];
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground",
                active && "bg-accent text-foreground",
              )}
            >
              <Icon aria-hidden className="size-4 shrink-0" />
              {item.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
