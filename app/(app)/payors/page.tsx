import Link from "next/link";
import type { ReactNode } from "react";
import { HandCoinsIcon } from "lucide-react";
import { requireAppUser } from "@/lib/auth/session";
import { countMissingDetails } from "@/lib/data/brandDetails";
import { getDb } from "@/lib/data/db";
import { countPayors, listPayors } from "@/lib/data/payors";
import { payorListSpec } from "@/lib/domain/entityLists";
import { PAYOR_CATEGORY_LABELS } from "@/lib/domain/entities";
import {
  clearFilters,
  parseListQuery,
  queryParams,
  toSearchString,
  type RawSearchParams,
} from "@/lib/domain/listQuery";
import { buttonVariants } from "@/components/ui/button";
import { EntityListLayout } from "@/components/lists/EntityListLayout";
import { BrandIcon } from "@/components/entities/BrandIcon";
import { ArchivedBadge } from "@/components/entities/ArchivedBadge";
import { currencyOptions, payorCategoryOptions } from "@/components/entities/fieldSpecs";

export const metadata = { title: "Payors · Budgety" };

// S-16 (F-10, F-12)
export default async function PayorsPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}): Promise<ReactNode> {
  const { user } = await requireAppUser();
  const db = getDb();
  const query = parseListQuery(payorListSpec, await searchParams);
  const [result, totalOwned, missing] = await Promise.all([
    listPayors(db, user.id, query),
    countPayors(db, user.id),
    countMissingDetails(db, user.id, "payor"),
  ]);
  const shown = { ...query, page: result.page };

  return (
    <EntityListLayout
      title="Payors"
      description="Who pays you: employers, tenants, investments and more."
      addHref="/payors/new"
      addLabel="Add payor"
      totalOwned={totalOwned}
      headerAction={
        missing > 0 ? (
          <Link href="/payors/complete-details" className={buttonVariants({ variant: "outline" })}>
            Complete details
          </Link>
        ) : null
      }
      empty={{
        icon: HandCoinsIcon,
        title: "No payors yet",
        description: "Add who pays you, so income lands in the right place in your budget.",
      }}
      toolbar={{
        params: queryParams(payorListSpec, shown),
        searchLabel: "Search payors",
        filters: [
          { key: "category", label: "Category", options: payorCategoryOptions, allLabel: "All categories" },
          { key: "currency", label: "Currency", options: currencyOptions(), allLabel: "All currencies" },
          {
            key: "status",
            label: "Status",
            options: [{ value: "archived", label: "Archived" }],
            allLabel: "Active",
          },
        ],
        sortOptions: [
          { value: "name:asc", label: "Name A–Z" },
          { value: "name:desc", label: "Name Z–A" },
          { value: "created:desc", label: "Newest first" },
          { value: "created:asc", label: "Oldest first" },
        ],
        sortValue: `${query.sort}:${query.dir}`,
      }}
      page={result.page}
      size={query.size}
      total={result.total}
      noun={{ one: "payor", other: "payors" }}
      clearHref={`/payors${toSearchString(payorListSpec, clearFilters(query))}`}
    >
      <ul className="flex flex-col gap-2" aria-label="Payors">
        {result.rows.map((row) => (
          <li key={row.id}>
            <Link
              href={`/payors/${row.id}`}
              className="flex items-center gap-3 rounded-lg border p-3 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <BrandIcon name={row.name} domain={row.domain} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="flex items-center gap-2 font-medium">
                  <span className="truncate">{row.name}</span>
                  {row.archivedAt ? <ArchivedBadge /> : null}
                </span>
                <span className="truncate text-sm text-muted-foreground">
                  {PAYOR_CATEGORY_LABELS[row.category]} · {row.currency}
                  {row.domain ? ` · ${row.domain}` : ""}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </EntityListLayout>
  );
}
