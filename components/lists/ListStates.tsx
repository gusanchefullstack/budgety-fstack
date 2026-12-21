import Link from "next/link";
import type { ReactNode } from "react";
import { SearchXIcon, type LucideIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

// Spec §5.4 empty state: an illustration, one sentence, "Add manually" and "Import" (S-20).
export function EmptyState({
  icon: Icon,
  title,
  description,
  addHref,
  addLabel,
  extra,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  addHref: string;
  // Set for lists that can't be imported: one link with this label, and no Import button.
  addLabel?: string;
  // Another way to start, after the add and import buttons.
  extra?: ReactNode;
}): ReactNode {
  return (
    <section
      aria-labelledby="empty-title"
      className="flex flex-col items-center gap-4 rounded-xl border border-dashed px-6 py-12 text-center"
    >
      <span className="flex size-14 items-center justify-center rounded-full bg-accent text-accent-foreground">
        <Icon aria-hidden className="size-7" />
      </span>
      <div className="flex flex-col gap-1">
        <h2 id="empty-title" className="text-lg font-semibold">
          {title}
        </h2>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        <Link href={addHref} className={buttonVariants({ variant: "default" })}>
          {addLabel ?? "Add manually"}
        </Link>
        {addLabel ? null : <ImportButton from={listOf(addHref)} />}
        {extra}
      </div>
    </section>
  );
}

// Opens S-20; `from` is the list it was opened from, so S-20's back link returns there.
export function ImportButton({ from }: { from: string }): ReactNode {
  return (
    <Link href={`/import?from=${from}`} className={buttonVariants({ variant: "outline" })}>
      Import
    </Link>
  );
}

// "/accounts/new" → "accounts"
export function listOf(addHref: string): string {
  return addHref.split("/")[1] ?? "transactions";
}

// AC-12.6
export function NoMatches({ clearHref }: { clearHref: string }): ReactNode {
  return (
    <div
      role="status"
      className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-6 py-10 text-center"
    >
      <SearchXIcon aria-hidden className="size-6 text-muted-foreground" />
      <p className="font-medium">No matches</p>
      <Link href={clearHref} className={buttonVariants({ variant: "outline" })}>
        Clear filters
      </Link>
    </div>
  );
}

// Spec §5.4 loading: skeleton rows.
export function ListSkeleton({ rows = 6 }: { rows?: number }): ReactNode {
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-2">
      <span className="sr-only">Loading…</span>
      <div className="h-9 w-full animate-pulse rounded-lg bg-muted" />
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex items-center gap-3 rounded-lg border p-3">
          <div className="size-9 animate-pulse rounded-full bg-muted" />
          <div className="flex flex-1 flex-col gap-2">
            <div className="h-3.5 w-1/3 animate-pulse rounded bg-muted" />
            <div className="h-3 w-1/2 animate-pulse rounded bg-muted" />
          </div>
        </div>
      ))}
    </div>
  );
}
