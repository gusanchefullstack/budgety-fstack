"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { NativeSelect } from "@/components/common/NativeSelect";
import { Label } from "@/components/ui/label";
import { DEFAULT_PAGE_SIZE, PAGE_SIZES, pageCount } from "@/lib/domain/listQuery";
import { cn } from "@/lib/utils";

type PaginationProps = {
  params: Record<string, string>;
  page: number;
  size: number;
  total: number;
  noun: { one: string; other: string };
};

// AC-12.4: 20 rows per page by default (10/20/50), with the total count.
export function Pagination({ params, page, size, total, noun }: PaginationProps): ReactNode {
  const pathname = usePathname();
  const router = useRouter();
  const pages = pageCount(total, size);

  function href(changes: Record<string, string | null>): string {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    const query = next.toString();
    return query ? `${pathname}?${query}` : pathname;
  }

  const pageHref = (target: number): string => href({ page: target > 1 ? String(target) : null });
  const first = total === 0 ? 0 : (page - 1) * size + 1;
  const last = Math.min(page * size, total);

  return (
    <nav
      aria-label="Pagination"
      className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
    >
      <p className="text-sm text-muted-foreground" data-testid="list-total">
        {first}–{last} of {total} {total === 1 ? noun.one : noun.other}
      </p>
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2">
          <Label htmlFor="page-size" className="whitespace-nowrap">
            Rows per page
          </Label>
          <NativeSelect
            id="page-size"
            className="w-20"
            value={String(size)}
            options={PAGE_SIZES.map((option) => ({ value: String(option), label: String(option) }))}
            onChange={(event) => {
              const value = Number(event.target.value);
              router.replace(href({ size: value === DEFAULT_PAGE_SIZE ? null : String(value), page: null }), {
                scroll: false,
              });
            }}
          />
        </div>
        <span className="text-sm whitespace-nowrap" aria-current="page">
          Page {page} of {pages}
        </span>
        <PageLink href={pageHref(page - 1)} disabled={page <= 1} label="Previous page">
          <ChevronLeftIcon aria-hidden />
        </PageLink>
        <PageLink href={pageHref(page + 1)} disabled={page >= pages} label="Next page">
          <ChevronRightIcon aria-hidden />
        </PageLink>
      </div>
    </nav>
  );
}

function PageLink({
  href,
  disabled,
  label,
  children,
}: {
  href: string;
  disabled: boolean;
  label: string;
  children: ReactNode;
}): ReactNode {
  const className = cn(
    buttonVariants({ variant: "outline", size: "icon" }),
    disabled && "pointer-events-none opacity-50",
  );
  if (disabled) {
    return (
      <span className={className} aria-disabled="true" aria-label={label} role="link">
        {children}
      </span>
    );
  }
  return (
    <Link href={href} className={className} aria-label={label} scroll={false}>
      {children}
    </Link>
  );
}
