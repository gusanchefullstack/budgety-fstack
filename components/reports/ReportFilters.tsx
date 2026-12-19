"use client";

import type { ReactNode } from "react";
import { FilterSelect } from "@/components/lists/FilterSelect";
import { DateFilter } from "@/components/lists/ListToolbar";
import { useUrlFilters } from "@/components/lists/useUrlFilters";
import { Label } from "@/components/ui/label";

type ReportFiltersProps = {
  // The current query, e.g. { report: "r1", budget: "…", from: "2026-01-01" }.
  params: Record<string, string>;
  budgets: { id: string; name: string }[];
  budgetId: string;
  from: string;
  to: string;
};

// AC-22.1 (D-109): budget and date range, kept in the URL so a report can be bookmarked and the PDF reads
// the same filters. Changing the budget resets the range to the new budget's.
export function ReportFilters({ params, budgets, budgetId, from, to }: ReportFiltersProps): ReactNode {
  const { pending, navigate } = useUrlFilters(params);

  return (
    <div className="grid grid-cols-2 gap-3 sm:flex sm:flex-row sm:flex-wrap sm:items-end" aria-busy={pending}>
      <div className="col-span-2 flex min-w-0 flex-col gap-1.5 sm:w-56">
        <Label htmlFor="report-budget">Budget</Label>
        <FilterSelect
          id="report-budget"
          value={budgetId}
          options={budgets.map((b) => ({ value: b.id, label: b.name }))}
          onCommit={(value) => navigate({ budget: value, from: null, to: null })}
        />
      </div>
      <DateFilter
        id="report-from"
        label="From"
        value={from}
        onCommit={(value) => navigate({ from: value || null })}
      />
      <DateFilter
        id="report-to"
        label="To"
        value={to}
        onCommit={(value) => navigate({ to: value || null })}
      />
    </div>
  );
}
