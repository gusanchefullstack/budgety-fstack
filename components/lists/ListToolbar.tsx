"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { SearchIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { SelectOption } from "@/components/common/NativeSelect";
import { FilterSelect } from "@/components/lists/FilterSelect";
import { useEarlyValue, useUrlFilters } from "@/components/lists/useUrlFilters";
import { SEARCH_DEBOUNCE_MS } from "@/lib/domain/listQuery";

export type ToolbarFilter = { key: string; label: string; options: SelectOption[]; allLabel: string };

type ListToolbarProps = {
  // The current URL query (already validated on the server), e.g. { q: "chase", type: "savings" }.
  params: Record<string, string>;
  searchLabel: string;
  filters: ToolbarFilter[];
  dateFilters?: { key: string; label: string }[];
  sortOptions: SelectOption[];
  sortValue: string;
};

// A date that filters the list. The year arrives digit by digit (0002, 0020, …) while it's typed, so only a
// complete date, or clearing it, changes the URL.
export function DateFilter({
  id,
  label,
  value,
  onCommit,
}: {
  id: string;
  label: string;
  value: string;
  onCommit: (value: string) => void;
}): ReactNode {
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    setText(value);
  }
  function change(next: string): void {
    setText(next);
    if (next === "" || next >= "1900") onCommit(next);
  }
  const field = useEarlyValue<HTMLInputElement>(value, change);
  return (
    <div className="flex min-w-0 flex-col gap-1.5 sm:w-40">
      <Label htmlFor={id}>{label}</Label>
      <Input ref={field} id={id} type="date" value={text} onChange={(event) => change(event.target.value)} />
    </div>
  );
}

// F-12: search (debounced, AC-12.1), filters (AC-12.2) and sort (AC-12.3), all kept in the URL (AC-12.5).
export function ListToolbar({
  params,
  searchLabel,
  filters,
  dateFilters = [],
  sortOptions,
  sortValue,
}: ListToolbarProps): ReactNode {
  const { pending, current, navigate } = useUrlFilters(params);
  const urlSearch = params.q ?? "";
  const [search, setSearch] = useState(urlSearch);
  // The last search this box sent, and the last URL search it saw: a URL change that the box didn't send
  // (Clear filters, the back button) replaces the text; its own debounced update never overwrites typing.
  const [sent, setSent] = useState(urlSearch);
  const [seen, setSeen] = useState(urlSearch);
  if (urlSearch !== seen) {
    setSeen(urlSearch);
    if (urlSearch !== sent) {
      setSent(urlSearch);
      setSearch(urlSearch);
    }
  }
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  // Any change goes back to page 1, so the user never lands on an empty page past the end.
  function change(changes: Record<string, string | null>): void {
    navigate({ ...changes, page: null });
  }

  function onSearchChange(value: string): void {
    setSearch(value);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const trimmed = value.trim();
      if (trimmed === (current().q ?? "")) return;
      setSent(trimmed);
      change({ q: trimmed || null });
    }, SEARCH_DEBOUNCE_MS);
  }
  const searchField = useEarlyValue<HTMLInputElement>(urlSearch, onSearchChange);

  return (
    <div className="grid grid-cols-2 gap-3 sm:flex sm:flex-row sm:flex-wrap sm:items-end" aria-busy={pending}>
      <div className="col-span-2 flex min-w-48 flex-1 flex-col gap-1.5">
        <Label htmlFor="list-search">{searchLabel}</Label>
        <div className="relative">
          <SearchIcon
            aria-hidden
            className="pointer-events-none absolute top-2 left-2.5 size-4 text-muted-foreground"
          />
          <Input
            ref={searchField}
            id="list-search"
            type="search"
            className="pl-8"
            value={search}
            maxLength={100}
            onChange={(event) => onSearchChange(event.target.value)}
          />
        </div>
      </div>
      {filters.map((filter) => (
        <div key={filter.key} className="flex min-w-0 flex-col gap-1.5 sm:w-44">
          <Label htmlFor={`filter-${filter.key}`}>{filter.label}</Label>
          <FilterSelect
            id={`filter-${filter.key}`}
            value={params[filter.key] ?? ""}
            options={filter.options}
            placeholder={filter.allLabel}
            onCommit={(value) => change({ [filter.key]: value || null })}
          />
        </div>
      ))}
      {dateFilters.map((filter) => (
        <DateFilter
          key={filter.key}
          id={`filter-${filter.key}`}
          label={filter.label}
          value={params[filter.key] ?? ""}
          onCommit={(value) => change({ [filter.key]: value || null })}
        />
      ))}
      <div className="flex min-w-0 flex-col gap-1.5 sm:w-44">
        <Label htmlFor="list-sort">Sort by</Label>
        <FilterSelect
          id="list-sort"
          value={sortValue}
          options={sortOptions}
          onCommit={(value) => {
            const [sort, dir] = value.split(":");
            change({ sort: sort ?? null, dir: dir ?? null });
          }}
        />
      </div>
    </div>
  );
}
