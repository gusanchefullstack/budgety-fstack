import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type Column = { key: string; label: string; numeric?: boolean };
export type Row = { id: string; cells: Record<string, ReactNode>; emphasis?: "group" | "total" };

// The table view under every chart (dataviz: identity and values never rest on colour alone). Focusable so
// keyboard users can scroll it sideways on a phone (axe scrollable-region-focusable).
export function ReportTable({
  caption,
  columns,
  rows,
}: {
  caption: string;
  columns: Column[];
  rows: Row[];
}): ReactNode {
  return (
    <div
      className="overflow-x-auto rounded-md focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      tabIndex={0}
      role="region"
      aria-label={`${caption} table`}
    >
      <table className="w-full min-w-[32rem] text-sm" data-testid="report-table">
        <caption className="sr-only">{caption}</caption>
        <thead className="text-left text-xs text-muted-foreground">
          <tr className="border-b">
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={cn("py-2 pr-3 font-medium last:pr-0", column.numeric && "text-right")}
              >
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.id}
              className={cn(
                "border-b last:border-b-0",
                row.emphasis === "group" && "bg-muted/50 font-medium",
                row.emphasis === "total" && "border-t-2 font-semibold",
              )}
            >
              {columns.map((column, index) => {
                const Cell = index === 0 ? "th" : "td";
                return (
                  <Cell
                    key={column.key}
                    {...(index === 0 ? { scope: "row" } : {})}
                    className={cn(
                      "py-2 pr-3 text-left font-[inherit] last:pr-0",
                      column.numeric && "text-right whitespace-nowrap tabular-nums",
                    )}
                  >
                    {row.cells[column.key] ?? ""}
                  </Cell>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
