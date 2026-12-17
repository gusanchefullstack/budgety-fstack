import type { ReactNode } from "react";
import { initialsOf } from "@/lib/domain/providers";

// AC-07.1: brand logos arrive with Logo.dev in P3; until then (and whenever no logo exists) initials stand in.
export function ProviderIcon({ name }: { name: string }): ReactNode {
  return (
    <span
      aria-hidden
      className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold text-secondary-foreground"
    >
      {initialsOf(name)}
    </span>
  );
}
