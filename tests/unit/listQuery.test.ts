import { describe, expect, it } from "vitest";
import {
  clampPage,
  clearFilters,
  escapeLike,
  hasActiveFilters,
  parseListQuery,
  queryParams,
  toSearchString,
} from "@/lib/domain/listQuery";
import { accountListSpec, providerListSpec } from "@/lib/domain/entityLists";

describe("F-12 list controls", () => {
  it("AC-12.4 defaults to 20 rows per page and accepts only 10, 20 or 50", () => {
    expect(parseListQuery(accountListSpec, {}).size).toBe(20);
    expect(parseListQuery(accountListSpec, { size: "50" }).size).toBe(50);
    expect(parseListQuery(accountListSpec, { size: "1000" }).size).toBe(20);
  });

  it("AC-12.3 sort and direction come from a whitelist", () => {
    expect(parseListQuery(accountListSpec, { sort: "balance", dir: "desc" })).toMatchObject({
      sort: "balance",
      dir: "desc",
    });
    expect(parseListQuery(accountListSpec, { sort: "user_id; drop table", dir: "sideways" })).toMatchObject({
      sort: "name",
      dir: "asc",
    });
    expect(parseListQuery(providerListSpec, { sort: "balance" }).sort).toBe("name");
  });

  it("AC-12.2 filters keep only allowed values", () => {
    const query = parseListQuery(providerListSpec, {
      category: "telecom",
      favorite: "1",
      status: "archived",
      extra: "x",
    });
    expect(query.filters).toEqual({ category: "telecom", favorite: "1", status: "archived" });
    expect(parseListQuery(providerListSpec, { category: "weapons", favorite: "yes" }).filters).toEqual({});
    expect(parseListQuery(accountListSpec, { currency: "EUR", type: "savings" }).filters).toEqual({
      currency: "EUR",
      type: "savings",
    });
    expect(parseListQuery(accountListSpec, { currency: "EURO" }).filters).toEqual({});
  });

  it("AC-12.5 the view round-trips through the URL, with defaults left out", () => {
    const query = parseListQuery(accountListSpec, {
      q: " chase ",
      type: "savings",
      sort: "created",
      dir: "desc",
      page: "3",
      size: "10",
    });
    const search = toSearchString(accountListSpec, query);
    expect(search).toBe("?q=chase&type=savings&sort=created&dir=desc&size=10&page=3");
    expect(parseListQuery(accountListSpec, Object.fromEntries(new URLSearchParams(search)))).toEqual(query);
    expect(toSearchString(accountListSpec, parseListQuery(accountListSpec, {}))).toBe("");
    expect(queryParams(accountListSpec, query)).toMatchObject({ q: "chase", page: "3" });
  });

  it("AC-12.6 Clear filters drops the search and filters but keeps sort and page size", () => {
    const query = parseListQuery(accountListSpec, {
      q: "x",
      type: "cash",
      sort: "created",
      size: "50",
      page: "4",
    });
    expect(hasActiveFilters(query)).toBe(true);
    const cleared = clearFilters(query);
    expect(hasActiveFilters(cleared)).toBe(false);
    expect(toSearchString(accountListSpec, cleared)).toBe("?sort=created&size=50");
  });

  it("bad pages fall back to 1 and pages past the end show the last page", () => {
    expect(parseListQuery(accountListSpec, { page: "-2" }).page).toBe(1);
    expect(parseListQuery(accountListSpec, { page: "abc" }).page).toBe(1);
    expect(clampPage(9, 45, 20)).toBe(3);
    expect(clampPage(2, 0, 20)).toBe(1);
  });

  it("AC-12.1 search text is literal in ILIKE and capped in length", () => {
    expect(escapeLike("50%_off\\")).toBe("50\\%\\_off\\\\");
    expect(parseListQuery(accountListSpec, { q: "a".repeat(500) }).q).toHaveLength(100);
  });
});
