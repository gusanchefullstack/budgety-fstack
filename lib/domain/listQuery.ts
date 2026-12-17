// F-12: list state (search, filters, sort, page) lives in the URL query (AC-12.5). Pure parsing and
// serialization; every value is checked against the list's spec, so nothing from the URL reaches SQL raw.

export const PAGE_SIZES = [10, 20, 50] as const;
export type PageSize = (typeof PAGE_SIZES)[number];
export const DEFAULT_PAGE_SIZE: PageSize = 20;
export const SEARCH_DEBOUNCE_MS = 300;
export const MAX_SEARCH_LENGTH = 100;

export type SortDir = "asc" | "desc";

export type ListSpec<Sort extends string = string, Filter extends string = string> = {
  sorts: readonly Sort[];
  defaultSort: Sort;
  defaultDir: SortDir;
  // Each filter accepts only the values its check allows; anything else is dropped.
  filters: Record<Filter, (value: string) => boolean>;
};

export type ListQuery<Sort extends string = string, Filter extends string = string> = {
  q: string;
  sort: Sort;
  dir: SortDir;
  page: number;
  size: PageSize;
  filters: Partial<Record<Filter, string>>;
};

export type RawSearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function parseListQuery<Sort extends string, Filter extends string>(
  spec: ListSpec<Sort, Filter>,
  params: RawSearchParams,
): ListQuery<Sort, Filter> {
  const q = (first(params.q) ?? "").trim().slice(0, MAX_SEARCH_LENGTH);
  const sortParam = first(params.sort);
  const sort = spec.sorts.find((key) => key === sortParam) ?? spec.defaultSort;
  const dirParam = first(params.dir);
  const dir: SortDir = dirParam === "asc" || dirParam === "desc" ? dirParam : spec.defaultDir;
  const pageNumber = Number.parseInt(first(params.page) ?? "1", 10);
  const page = Number.isFinite(pageNumber) && pageNumber >= 1 ? pageNumber : 1;
  const sizeNumber = Number(first(params.size));
  const size = PAGE_SIZES.find((option) => option === sizeNumber) ?? DEFAULT_PAGE_SIZE;
  const filters: Partial<Record<Filter, string>> = {};
  for (const key of Object.keys(spec.filters) as Filter[]) {
    const value = first(params[key]);
    if (value !== undefined && value !== "" && spec.filters[key](value)) filters[key] = value;
  }
  return { q, sort, dir, page, size, filters };
}

// Only non-default values go in the URL, so a fresh list has a clean address.
export function toSearchString<Sort extends string, Filter extends string>(
  spec: ListSpec<Sort, Filter>,
  query: ListQuery<Sort, Filter>,
): string {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  for (const key of Object.keys(spec.filters) as Filter[]) {
    const value = query.filters[key];
    if (value) params.set(key, value);
  }
  if (query.sort !== spec.defaultSort) params.set("sort", query.sort);
  if (query.dir !== spec.defaultDir) params.set("dir", query.dir);
  if (query.size !== DEFAULT_PAGE_SIZE) params.set("size", String(query.size));
  if (query.page > 1) params.set("page", String(query.page));
  const text = params.toString();
  return text ? `?${text}` : "";
}

// AC-12.6: "Clear filters" resets the search and filters but keeps the sort and page size.
export function clearFilters<Sort extends string, Filter extends string>(
  query: ListQuery<Sort, Filter>,
): ListQuery<Sort, Filter> {
  return { ...query, q: "", filters: {}, page: 1 };
}

export function hasActiveFilters(query: ListQuery): boolean {
  return query.q !== "" || Object.values(query.filters).some(Boolean);
}

export function pageCount(total: number, size: number): number {
  return Math.max(1, Math.ceil(total / size));
}

// A page past the end (e.g. after a filter shrinks the list) shows the last page instead of nothing.
export function clampPage(page: number, total: number, size: number): number {
  return Math.min(Math.max(1, page), pageCount(total, size));
}

// ILIKE treats % and _ as wildcards; a user typing them means the characters themselves.
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (match) => `\\${match}`);
}

export const oneOf =
  (values: readonly string[]) =>
  (value: string): boolean =>
    values.includes(value);

// The validated query as plain params for client components (page is the clamped page actually shown).
export function queryParams<Sort extends string, Filter extends string>(
  spec: ListSpec<Sort, Filter>,
  query: ListQuery<Sort, Filter>,
): Record<string, string> {
  return Object.fromEntries(new URLSearchParams(toSearchString(spec, query)));
}
