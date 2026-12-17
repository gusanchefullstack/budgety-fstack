import Link from "next/link";
import type { ReactNode } from "react";
import { LandmarkIcon } from "lucide-react";
import { requireAppUser } from "@/lib/auth/session";
import { getDb } from "@/lib/data/db";
import { countAccounts, listAccounts } from "@/lib/data/accounts";
import { requestLocale } from "@/lib/i18n/locale";
import { accountListSpec } from "@/lib/domain/entityLists";
import { ACCOUNT_TYPE_LABELS, formatMoney } from "@/lib/domain/entities";
import {
  clearFilters,
  parseListQuery,
  queryParams,
  toSearchString,
  type RawSearchParams,
} from "@/lib/domain/listQuery";
import { EntityListLayout } from "@/components/lists/EntityListLayout";
import { BrandIcon } from "@/components/entities/BrandIcon";
import { ArchivedBadge } from "@/components/entities/ArchivedBadge";
import { accountTypeOptions, currencyOptions } from "@/components/entities/fieldSpecs";

export const metadata = { title: "Accounts · Budgety" };

// S-14 (F-09, F-12)
export default async function AccountsPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}): Promise<ReactNode> {
  const { user } = await requireAppUser();
  const db = getDb();
  const query = parseListQuery(accountListSpec, await searchParams);
  const [result, totalOwned, locale] = await Promise.all([
    listAccounts(db, user.id, query),
    countAccounts(db, user.id),
    requestLocale(),
  ]);
  const shown = { ...query, page: result.page };

  return (
    <EntityListLayout
      title="Accounts"
      description="Where your money sits: bank accounts, cards and cash."
      addHref="/accounts/new"
      addLabel="Add account"
      totalOwned={totalOwned}
      empty={{
        icon: LandmarkIcon,
        title: "No accounts yet",
        description: "Add your bank accounts, cards and cash to start tracking your money.",
      }}
      toolbar={{
        params: queryParams(accountListSpec, shown),
        searchLabel: "Search accounts",
        filters: [
          { key: "type", label: "Type", options: accountTypeOptions, allLabel: "All types" },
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
          { value: "balance:desc", label: "Balance, high to low" },
          { value: "balance:asc", label: "Balance, low to high" },
        ],
        sortValue: `${query.sort}:${query.dir}`,
      }}
      page={result.page}
      size={query.size}
      total={result.total}
      noun={{ one: "account", other: "accounts" }}
      clearHref={`/accounts${toSearchString(accountListSpec, clearFilters(query))}`}
    >
      <ul className="flex flex-col gap-2" aria-label="Accounts">
        {result.rows.map((row) => (
          <li key={row.id}>
            <Link
              href={`/accounts/${row.id}`}
              className="flex items-center gap-3 rounded-lg border p-3 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <BrandIcon
                name={row.institution}
                brand={row.type === "cash" ? null : row.institution}
                domain={row.domain}
              />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="flex items-center gap-2 font-medium">
                  <span className="truncate">{row.name}</span>
                  {row.archivedAt ? <ArchivedBadge /> : null}
                </span>
                <span className="truncate text-sm text-muted-foreground">
                  {row.institution} · {ACCOUNT_TYPE_LABELS[row.type]} · {row.currency}
                </span>
              </span>
              <span className="text-right font-medium tabular-nums" data-testid="account-balance">
                {formatMoney(row.balance, row.currency, locale)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </EntityListLayout>
  );
}
