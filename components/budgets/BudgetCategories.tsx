import Link from "next/link";
import type { ReactNode } from "react";
import { PlusIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { BrandIcon } from "@/components/entities/BrandIcon";
import { describeSchedule, type CategoryView, type ItemView } from "@/lib/domain/budgetModel";
import { needsWantsSavingsLabels, type CategoryKind } from "@/lib/domain/budgets";
import { sumAmounts } from "@/lib/domain/buckets";
import { formatDate, type IsoDate } from "@/lib/domain/dates";
import { formatMoney } from "@/lib/domain/entities";
import { BucketTimeline } from "./BucketTimeline";
import { DeleteCategoryButton } from "./DeleteCategoryButton";

type BudgetCategoriesProps = {
  budget: { id: string; startDate: IsoDate; endDate: IsoDate; baseCurrency: string };
  // AC-15.1: the Budget Builder's reason per category id (Automatic drafts).
  rationales?: Record<string, string>;
  kind: CategoryKind;
  categories: CategoryView[];
  locale: string;
  today: IsoDate;
  editable: boolean;
};

const titles: Record<CategoryKind, { heading: string; noun: string; empty: string }> = {
  income: {
    heading: "Incomes",
    noun: "income",
    empty: "No income categories yet. Add one in the monthly plan.",
  },
  expense: {
    heading: "Expenses",
    noun: "expense",
    empty: "No expense categories yet. Add one in the monthly plan.",
  },
};

function planned(items: ItemView[]): string {
  return sumAmounts(items.flatMap((item) => item.buckets.map((b) => b.expectedAmount)));
}

// S-11 Incomes / Expenses: category → item tree; each item expands to its bucket table (spec § 5.4).
export function BudgetCategories({
  budget,
  kind,
  categories,
  locale,
  today,
  editable,
  rationales,
}: BudgetCategoriesProps): ReactNode {
  const money = (amount: string) => formatMoney(amount, budget.baseCurrency, locale);
  const shown = categories.filter((category) => category.kind === kind);
  const title = titles[kind];
  const headingId = `budget-${kind}`;

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id={headingId} className="text-lg font-semibold">
          {title.heading}
        </h2>
        <span className="text-sm text-muted-foreground tabular-nums" data-testid={`planned-${kind}`}>
          Planned {money(planned(shown.flatMap((category) => category.items)))}
        </span>
      </div>
      {shown.length === 0 ? <p className="text-sm text-muted-foreground">{title.empty}</p> : null}
      {shown.map((category) => (
        <article
          key={category.id}
          aria-labelledby={`category-${category.id}`}
          className="flex flex-col rounded-xl border"
          data-testid="budget-category"
        >
          <header className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
            <h3 id={`category-${category.id}`} className="font-medium">
              {category.name}
            </h3>
            {category.needsWantsSavings ? (
              <span className="rounded-full border px-2 py-0.5 text-xs text-muted-foreground">
                {needsWantsSavingsLabels[category.needsWantsSavings]}
              </span>
            ) : null}
            <span className="ml-auto text-sm text-muted-foreground tabular-nums">
              {money(planned(category.items))}
            </span>
            {rationales?.[category.id] ? (
              <p className="basis-full text-sm text-muted-foreground" data-testid="draft-rationale">
                {rationales[category.id]}
              </p>
            ) : null}
            {editable ? (
              <span className="flex gap-1">
                <Link
                  href={`/budgets/${budget.id}/items/new?category=${category.id}`}
                  className={buttonVariants({ variant: "ghost", size: "sm" })}
                  aria-label={`Add detail to ${category.name}`}
                >
                  <PlusIcon aria-hidden />
                  Detail
                </Link>
                <DeleteCategoryButton budgetId={budget.id} id={category.id} name={category.name} />
              </span>
            ) : null}
          </header>
          {category.items.length === 0 ? (
            <p className="px-4 py-3 text-sm text-muted-foreground">No details yet.</p>
          ) : (
            <ul className="flex flex-col divide-y" aria-label={`${category.name} items`}>
              {category.items.map((item) => {
                // D-148: the category's own line holds what its details leave; it follows the plan above.
                const line = item.isCategoryLine;
                const label = line
                  ? category.items.length > 1
                    ? `Everything else in ${category.name}`
                    : category.name
                  : item.name;
                const narrower = item.startDate !== budget.startDate || item.endDate !== budget.endDate;
                return (
                  <li key={item.id} className="flex flex-col gap-2 px-4 py-3" data-testid="budget-item">
                    <div className="flex items-start gap-3">
                      <BrandIcon
                        name={item.counterparty?.name ?? label}
                        domain={item.counterparty?.domain ?? null}
                      />
                      <div className="flex min-w-0 flex-1 flex-col">
                        {editable && !line ? (
                          <Link
                            href={`/budgets/${budget.id}/items/${item.id}`}
                            className="truncate font-medium underline-offset-4 hover:underline"
                          >
                            {item.name}
                          </Link>
                        ) : (
                          <span className="truncate font-medium">{label}</span>
                        )}
                        <span className="text-sm text-muted-foreground">
                          {line ? "Monthly, from the plan" : describeSchedule(item, locale)}
                          {item.counterparty ? ` · ${item.counterparty.name}` : ""}
                          {narrower
                            ? ` · ${formatDate(item.startDate, locale)} – ${formatDate(item.endDate, locale)}`
                            : ""}
                        </span>
                      </div>
                      <div className="flex flex-col items-end text-sm">
                        <span className="font-medium tabular-nums">{money(item.amount)}</span>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {money(planned([item]))} planned
                        </span>
                      </div>
                    </div>
                    <details open className="group rounded-lg bg-muted/40 px-3 py-2">
                      <summary className="cursor-pointer text-sm text-muted-foreground select-none">
                        {item.buckets.length} {item.buckets.length === 1 ? "bucket" : "buckets"}
                      </summary>
                      <div className="pt-2">
                        <BucketTimeline
                          buckets={item.buckets}
                          kind={kind}
                          currency={budget.baseCurrency}
                          locale={locale}
                          today={today}
                          caption={`Buckets for ${label}`}
                        />
                      </div>
                    </details>
                  </li>
                );
              })}
            </ul>
          )}
        </article>
      ))}
    </section>
  );
}
