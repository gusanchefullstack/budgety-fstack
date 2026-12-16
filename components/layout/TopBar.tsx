import type { ReactNode } from "react";
import { Logo } from "@/components/brand/Logo";
import { LogoutButton } from "@/components/layout/LogoutButton";
import { MobileNav } from "@/components/layout/MobileNav";
import { NavLinks } from "@/components/layout/NavLinks";
import { UserMenu } from "@/components/layout/UserMenu";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { topNavItems } from "@/lib/navigation";

type TopBarProps = { email: string; imageUrl: string | null };

export function TopBar({ email, imageUrl }: TopBarProps): ReactNode {
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-background">
      <div className="flex h-16 items-center gap-3 px-4">
        <MobileNav logout={<LogoutButton />} />
        <Logo href="/dashboard" />
        <nav aria-label="Main" className="ml-6 hidden md:block">
          <NavLinks items={topNavItems} orientation="horizontal" />
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <ThemeToggle />
          <UserMenu email={email} imageUrl={imageUrl} />
        </div>
      </div>
    </header>
  );
}
