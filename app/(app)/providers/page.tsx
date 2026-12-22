import Link from "next/link";
import type { ReactNode } from "react";
import { StoreIcon } from "lucide-react";
import { requireAppUser } from "@/lib/auth/session";
import { countMissingDetails } from "@/lib/data/brandDetails";
import { getDb } from "@/lib/data/db";
import { countProviders, listProvidersPage } from "@/lib/data/providers";
import { providerListSpec } from "@/lib/domain/entityLists";
import { CATEGORY_LABELS } from "@/lib/domain/providers";
import { addressLine } from "@/lib/domain/entityForms";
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
import { FavoriteToggle } from "@/components/providers/FavoriteToggle";
import { providerCategoryOptions } from "@/components/entities/fieldSpecs";

export const metadata = { title: "Providers · Budgety" };

// S-18 (F-11, F-12)
export default async function ProvidersPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}): Promise<ReactNode> {
  const { user } = await requireAppUser();
  const db = getDb();
  const query = parseListQuery(providerListSpec, await searchParams);
  const [result, totalOwned, missing] = await Promise.all([
    listProvidersPage(db, user.id, query),
    countProviders(db, user.id),
    countMissingDetails(db, user.id, "provider"),
  ]);
  const shown = { ...query, page: result.page };

  return (
    <EntityListLayout
      title="Providers"
      description="Whom you pay: utilities, stores, services. Star your favorites."
      addHref="/providers/new"
      addLabel="Add provider"
      totalOwned={totalOwned}
      emptyAction={
        <Link href="/providers/nearby" className={buttonVariants({ variant: "outline" })}>
          Suggest nearby
        </Link>
      }
      headerAction={
        <>
          {/* S-07 (D-147): nearby suggestions moved here from first-login setup. */}
          <Link href="/providers/nearby" className={buttonVariants({ variant: "outline" })}>
            Suggest nearby
          </Link>
          {missing > 0 ? (
            <Link href="/providers/complete-details" className={buttonVariants({ variant: "outline" })}>
              Complete details
            </Link>
          ) : null}
        </>
      }
      empty={{
        icon: StoreIcon,
        title: "No providers yet",
        description: "Add the companies you pay, so expenses land in the right place in your budget.",
      }}
      toolbar={{
        params: queryParams(providerListSpec, shown),
        searchLabel: "Search providers",
        filters: [
          {
            key: "category",
            label: "Category",
            options: providerCategoryOptions,
            allLabel: "All categories",
          },
          {
            key: "favorite",
            label: "Favorites",
            options: [{ value: "1", label: "Favorites only" }],
            allLabel: "All providers",
          },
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
      noun={{ one: "provider", other: "providers" }}
      clearHref={`/providers${toSearchString(providerListSpec, clearFilters(query))}`}
    >
      <ul className="flex flex-col gap-2" aria-label="Providers">
        {result.rows.map((row) => {
          const where = addressLine(row.address);
          return (
            <li key={row.id} className="flex items-center gap-1 rounded-lg border pr-2 hover:bg-accent">
              <Link
                href={`/providers/${row.id}`}
                className="flex min-w-0 flex-1 items-center gap-3 rounded-lg p-3 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <BrandIcon name={row.name} domain={row.domain} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="flex items-center gap-2 font-medium">
                    <span className="truncate">{row.name}</span>
                    {row.archivedAt ? <ArchivedBadge /> : null}
                  </span>
                  <span className="truncate text-sm text-muted-foreground">
                    {CATEGORY_LABELS[row.category]}
                    {row.currency ? ` · ${row.currency}` : ""}
                    {where ? ` · ${where}` : ""}
                  </span>
                </span>
              </Link>
              <FavoriteToggle id={row.id} name={row.name} favorite={row.favorite} />
            </li>
          );
        })}
      </ul>
    </EntityListLayout>
  );
}
