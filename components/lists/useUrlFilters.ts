"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useTransition, type RefObject } from "react";

type Changes = Record<string, string | null>;

// Filters kept in the URL (AC-12.5). `params` is the query the page was drawn with; a second change made
// before the first one arrives builds on the first, not on `params`, so neither is lost.
export function useUrlFilters(params: Record<string, string>): {
  pending: boolean;
  current: () => Record<string, string>;
  navigate: (changes: Changes) => void;
} {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const latest = useRef(params);
  const key = new URLSearchParams(params).toString();
  const synced = useRef(key);

  // Once nothing is on its way, the URL wins: Clear filters, a tab or the back button may have changed it.
  useEffect(() => {
    if (pending || synced.current === key) return;
    synced.current = key;
    latest.current = Object.fromEntries(new URLSearchParams(key));
  }, [pending, key]);

  function navigate(changes: Changes): void {
    const next = new URLSearchParams(latest.current);
    for (const [name, value] of Object.entries(changes)) {
      if (value) next.set(name, value);
      else next.delete(name);
    }
    latest.current = Object.fromEntries(next);
    const query = next.toString();
    startTransition(() => router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false }));
  }

  return { pending, current: () => latest.current, navigate };
}

// A field filled in before the page's JavaScript has loaded fires no React event, so its value would show
// without being applied. This applies it once, when the field comes alive.
export function useEarlyValue<Field extends HTMLInputElement | HTMLSelectElement>(
  rendered: string,
  apply: (value: string) => void,
): RefObject<Field | null> {
  const field = useRef<Field>(null);
  const first = useRef({ rendered, apply });
  useEffect(() => {
    const element = field.current;
    if (!element || element.value === first.current.rendered) return;
    // A select that has no option for its value shows another one; nobody chose that.
    if (
      element instanceof HTMLSelectElement &&
      ![...element.options].some((option) => option.value === first.current.rendered)
    ) {
      return;
    }
    first.current.apply(element.value);
  }, []);
  return field;
}
