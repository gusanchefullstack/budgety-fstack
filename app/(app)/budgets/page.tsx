import Link from "next/link";
import type { ReactNode } from "react";
import { WalletIcon } from "lucide-react";
import { requireAppUser } from "@/lib/auth/session";
import { requestLocale } from "@/lib/i18n/locale";
import { budgetListSpec } from "@/lib/domain/budgetModel";
import { effectiveStatus } from "@/lib/domain/budgets";
import { sumAmounts } from "@/lib/domain/buckets";
import { formatDate, todayIn } from "@/lib/domain/dates";
import { formatMoney } from "@/lib/domain/entities";
import {
  clearFilters,
  parseListQuery,
  queryParams,
  toSearchString,
  type RawSearchParams,
} from "@/lib/domain/listQuery";
import { getDb } from "@/lib/data/db";
import { countBudgets, listBudgets } from "@/lib/data/budgets";
import { BUDGET_MESSAGES } from "@/lib/domain/budgets";
import { FormMessage } from "@/components/auth/FormMessage";
import { EntityListLayout } from "@/components/lists/EntityListLayout";
import { BudgetStatusBadge } from "@/components/budgets/BudgetStatusBadge";
import { currencyOptions } from "@/components/entities/fieldSpecs";

export const metadata = { title: "Budgets · Budgety" };

// S-09 (F-13, F-12)
export default async function BudgetsPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}): Promise<ReactNode> {
  const { user, profile } = await requireAppUser();
  const params = await searchParams;
  const query = parseListQuery(budgetListSpec, params);
  const today = todayIn(profile.timezone);
  const db = getDb();
  const [result, totalOwned, locale] = await Promise.all([
    listBudgets(db, user.id, query, today),
    countBudgets(db, user.id),
    requestLocale(),
  ]);
  const unallocated = Number(params.unallocated);
  const shown = { ...query, page: result.page };

  return (
    <>
      {unallocated > 0 ? (
        <div className="mb-4">
          <FormMessage tone="success" message={BUDGET_MESSAGES.deletedUnallocated(unallocated)} />
        </div>
      ) : null}
      <EntityListLayout
        title="Budgets"
        description="Your plans: what you expect to earn and spend, period by period."
        addHref="/budgets/new"
        addLabel="New budget"
        totalOwned={totalOwned}
        empty={{
          icon: WalletIcon,
          title: "No budgets yet",
          description: "Create a budget to plan your income, expenses and savings goal for the year.",
        }}
        toolbar={{
          params: queryParams(budgetListSpec, shown),
          searchLabel: "Search budgets",
          filters: [
            {
              key: "status",
              label: "Status",
              options: [
                { value: "active", label: "Active" },
                { value: "closed", label: "Closed" },
                { value: "draft", label: "Draft" },
              ],
              allLabel: "All statuses",
            },
            { key: "currency", label: "Currency", options: currencyOptions(), allLabel: "All currencies" },
          ],
          sortOptions: [
            { value: "start:desc", label: "Latest period first" },
            { value: "start:asc", label: "Earliest period first" },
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
        noun={{ one: "budget", other: "budgets" }}
        importable={false}
        clearHref={`/budgets${toSearchString(budgetListSpec, clearFilters(query))}`}
      >
        <ul className="flex flex-col gap-2" aria-label="Budgets">
          {result.rows.map((row) => {
            const money = (amount: string) => formatMoney(amount, row.baseCurrency, locale);
            const savings = sumAmounts([row.plannedIncome, `-${row.plannedExpense}`]);
            return (
              <li key={row.id}>
                <Link
                  href={`/budgets/${row.id}`}
                  className="flex flex-col gap-2 rounded-lg border p-3 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 xl:flex-row xl:items-center xl:gap-4"
                >
                  <span className="flex min-w-0 flex-col xl:min-w-64 xl:flex-1">
                    <span className="flex items-center gap-2 font-medium">
                      <span className="truncate">{row.name}</span>
                      <BudgetStatusBadge status={effectiveStatus(row.status, row.endDate, today)} />
                    </span>
                    <span className="truncate text-sm text-muted-foreground">
                      {formatDate(row.startDate, locale)} – {formatDate(row.endDate, locale)} ·{" "}
                      {row.baseCurrency} · {row.itemCount} {row.itemCount === 1 ? "item" : "items"}
                    </span>
                  </span>
                  <span className="grid grid-cols-3 gap-4 text-sm xl:text-right">
                    <span className="flex flex-col">
                      <span className="text-xs text-muted-foreground">Income</span>
                      <span className="tabular-nums">{money(row.plannedIncome)}</span>
                    </span>
                    <span className="flex flex-col">
                      <span className="text-xs text-muted-foreground">Expenses</span>
                      <span className="tabular-nums">{money(row.plannedExpense)}</span>
                    </span>
                    <span className="flex flex-col">
                      <span className="text-xs text-muted-foreground">Savings / goal</span>
                      <span className="tabular-nums" data-testid="budget-savings">
                        {money(savings)} / {money(row.savingsTarget)}
                      </span>
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </EntityListLayout>
    </>
  );
}
