import type { ReactNode } from "react";

export function ArchivedBadge(): ReactNode {
  return (
    <span className="rounded-full border px-2 py-0.5 text-xs font-normal text-muted-foreground">
      Archived
    </span>
  );
}
