"use client";

import type { ReactNode } from "react";
import { useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { NativeSelect } from "@/components/common/NativeSelect";
import { DateFilter } from "@/components/lists/ListToolbar";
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
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();

  function navigate(changes: Record<string, string | null>): void {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    startTransition(() => router.replace(`${pathname}?${next.toString()}`, { scroll: false }));
  }

  return (
    <div className="grid grid-cols-2 gap-3 sm:flex sm:flex-row sm:flex-wrap sm:items-end" aria-busy={pending}>
      <div className="col-span-2 flex min-w-0 flex-col gap-1.5 sm:w-56">
        <Label htmlFor="report-budget">Budget</Label>
        <NativeSelect
          id="report-budget"
          value={budgetId}
          options={budgets.map((b) => ({ value: b.id, label: b.name }))}
          onChange={(event) => navigate({ budget: event.target.value, from: null, to: null })}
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
