import type { ReactNode } from "react";
import { LogoutButton } from "@/components/layout/LogoutButton";
import { NavLinks } from "@/components/layout/NavLinks";
import { sideNavItems } from "@/lib/navigation";

export function Sidebar(): ReactNode {
  return (
    <aside className="hidden w-56 shrink-0 flex-col justify-between border-r border-border bg-sidebar p-3 md:flex">
      <nav aria-label="Sections">
        <NavLinks items={sideNavItems} orientation="vertical" />
      </nav>
      <LogoutButton />
    </aside>
  );
}
