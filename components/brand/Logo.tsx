import Link from "next/link";
import { PiggyBank } from "lucide-react";
import type { ReactNode } from "react";

type LogoProps = { href: string };

export function Logo({ href }: LogoProps): ReactNode {
  return (
    <Link
      href={href}
      className="flex items-center gap-2 font-semibold text-foreground"
      aria-label="Budgety home"
    >
      <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
        <PiggyBank className="size-5" aria-hidden />
      </span>
      <span className="text-lg">Budgety</span>
    </Link>
  );
}
