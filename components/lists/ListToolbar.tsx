"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { SearchIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, type SelectOption } from "@/components/common/NativeSelect";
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
  return (
    <div className="flex min-w-0 flex-col gap-1.5 sm:w-40">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="date"
        value={text}
        onChange={(event) => {
          const next = event.target.value;
          setText(next);
          if (next === "" || next >= "1900") onCommit(next);
        }}
      />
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
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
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
  function navigate(changes: Record<string, string | null>): void {
    const next = new URLSearchParams(params);
    next.delete("page");
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    const query = next.toString();
    startTransition(() => router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false }));
  }

  function onSearchChange(value: string): void {
    setSearch(value);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const trimmed = value.trim();
      if (trimmed === urlSearch) return;
      setSent(trimmed);
      navigate({ q: trimmed || null });
    }, SEARCH_DEBOUNCE_MS);
  }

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
          <NativeSelect
            id={`filter-${filter.key}`}
            value={params[filter.key] ?? ""}
            options={filter.options}
            placeholder={filter.allLabel}
            onChange={(event) => navigate({ [filter.key]: event.target.value || null })}
          />
        </div>
      ))}
      {dateFilters.map((filter) => (
        <DateFilter
          key={filter.key}
          id={`filter-${filter.key}`}
          label={filter.label}
          value={params[filter.key] ?? ""}
          onCommit={(value) => navigate({ [filter.key]: value || null })}
        />
      ))}
      <div className="flex min-w-0 flex-col gap-1.5 sm:w-44">
        <Label htmlFor="list-sort">Sort by</Label>
        <NativeSelect
          id="list-sort"
          value={sortValue}
          options={sortOptions}
          onChange={(event) => {
            const [sort, dir] = event.target.value.split(":");
            navigate({ sort: sort ?? null, dir: dir ?? null });
          }}
        />
      </div>
    </div>
  );
}
