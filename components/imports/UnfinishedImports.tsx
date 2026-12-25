import Link from "next/link";
import type { ReactNode } from "react";
import { FileTextIcon, LandmarkIcon } from "lucide-react";
import { RefreshWhileReading } from "@/components/imports/RefreshWhileReading";
import { formatDate } from "@/lib/domain/dates";
import type { ImportSummary } from "@/lib/domain/imports";

const STATUS_LABEL: Record<ImportSummary["status"], string> = {
  extracting: "Reading…",
  review: "Ready to review",
  done: "Imported",
  failed: "Couldn't be read",
};

// D-102: imports whose review wasn't confirmed or discarded yet, to pick up again. After several files are
// uploaded together it also follows them being read (D-153).
export function UnfinishedImports({
  imports,
  locale,
}: {
  imports: ImportSummary[];
  locale: string;
}): ReactNode {
  if (imports.length === 0) return null;
  return (
    <section aria-labelledby="unfinished-heading" className="flex flex-col gap-3">
      <h2 id="unfinished-heading" className="text-base font-semibold">
        Unfinished imports
      </h2>
      {imports.some((item) => item.status === "extracting") ? <RefreshWhileReading /> : null}
      <ul className="flex flex-col gap-2">
        {imports.map((item) => (
          <li key={item.id}>
            <Link
              href={`/import/${item.id}`}
              className="flex items-center gap-3 rounded-lg border p-3 transition-colors hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              {item.source === "plaid" ? (
                <LandmarkIcon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
              ) : (
                <FileTextIcon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
              )}
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-medium">{item.fileName}</span>
                <span className="text-xs text-muted-foreground">
                  {item.source === "plaid" ? "From the bank" : "Uploaded"}{" "}
                  {formatDate(item.createdAt.slice(0, 10), locale)}
                  {item.status === "review" ? ` · ${item.transactionCount} transactions` : ""}
                </span>
              </span>
              <span className="shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium">
                {STATUS_LABEL[item.status]}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
