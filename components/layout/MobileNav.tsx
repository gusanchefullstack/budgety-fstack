"use client";

import { Menu } from "lucide-react";
import { useState, type ReactNode } from "react";
import { NavLinks } from "@/components/layout/NavLinks";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { sideNavItems, topNavItems } from "@/lib/navigation";

type MobileNavProps = { logout: ReactNode };

export function MobileNav({ logout }: MobileNavProps): ReactNode {
  const [open, setOpen] = useState(false);
  const close = (): void => setOpen(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={<Button variant="ghost" size="icon" aria-label="Open menu" className="md:hidden" />}
      >
        <Menu aria-hidden />
      </SheetTrigger>
      <SheetContent side="left" className="p-4">
        <SheetTitle>Menu</SheetTitle>
        <nav aria-label="Main" className="flex flex-col gap-3">
          <NavLinks items={topNavItems} orientation="vertical" onNavigate={close} />
          <Separator />
          <NavLinks items={sideNavItems} orientation="vertical" onNavigate={close} />
        </nav>
        <div className="mt-auto">{logout}</div>
      </SheetContent>
    </Sheet>
  );
}
