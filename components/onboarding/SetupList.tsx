import type { ReactNode } from "react";
import { StarIcon } from "lucide-react";
import { BrandIcon } from "@/components/entities/BrandIcon";

export type SetupRow = {
  id: string;
  name: string;
  detail: string;
  domain: string | null;
  favorite?: boolean;
};

// D-147: what a setup step already has (from the import or added here), newest additions included.
export function SetupList({
  rows,
  empty,
  label,
}: {
  rows: SetupRow[];
  empty: string;
  label: string;
}): ReactNode {
  if (rows.length === 0)
    return (
      <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">{empty}</p>
    );
  return (
    <ul aria-label={label} className="flex flex-col divide-y rounded-lg border">
      {rows.map((row) => (
        <li key={row.id} className="flex items-center gap-3 p-3">
          <BrandIcon name={row.name} domain={row.domain} />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="flex items-center gap-1.5 truncate font-medium">
              {row.name}
              {row.favorite ? (
                <StarIcon aria-label="Favorite" className="size-3.5 shrink-0 fill-current text-warning" />
              ) : null}
            </span>
            <span className="truncate text-sm text-muted-foreground">{row.detail}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
