import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronLeftIcon } from "lucide-react";

export function EntityPageHeader({
  backHref,
  backLabel,
  title,
  icon,
  subtitle,
}: {
  backHref: string;
  backLabel: string;
  title: string;
  icon?: ReactNode;
  subtitle?: ReactNode;
}): ReactNode {
  return (
    <header className="flex flex-col gap-3">
      <Link
        href={backHref}
        className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ChevronLeftIcon aria-hidden className="size-4" />
        {backLabel}
      </Link>
      <div className="flex items-center gap-3">
        {icon}
        <div className="flex flex-col gap-0.5">
          <h1 className="text-2xl font-semibold">{title}</h1>
          {subtitle ? <div className="text-sm text-muted-foreground">{subtitle}</div> : null}
        </div>
      </div>
    </header>
  );
}
