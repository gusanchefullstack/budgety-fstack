import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { PlusIcon } from "lucide-react";
import { requireAppUser } from "@/lib/auth/session";
import { requestLocale } from "@/lib/i18n/locale";
import { isUuid } from "@/lib/domain/ids";
import { BUDGET_MESSAGES, effectiveStatus } from "@/lib/domain/budgets";
import { sumAmounts } from "@/lib/domain/buckets";
import { formatDate, todayIn } from "@/lib/domain/dates";
import { formatMoney, trimDecimal } from "@/lib/domain/entities";
import { getDb } from "@/lib/data/db";
import { getBudget } from "@/lib/data/budgets";
import { FormMessage } from "@/components/auth/FormMessage";
import { saveBudgetAction } from "@/actions/budgets";
import { buttonVariants } from "@/components/ui/button";
import { Section } from "@/components/common/Section";
import { EntityPageHeader } from "@/components/entities/EntityPageHeader";
import { currencyOptions } from "@/components/entities/fieldSpecs";
import { BudgetCategories } from "@/components/budgets/BudgetCategories";
import { BudgetTree, type TreeRow } from "@/components/budgets/BudgetTree";
import { detailMonthlyCents, fromCents, monthsDue, toCents } from "@/lib/domain/budgetTree";
import { DraftBanner } from "@/components/budgets/DraftBanner";
import { BudgetForm } from "@/components/budgets/BudgetForm";
import { BudgetStatusBadge } from "@/components/budgets/BudgetStatusBadge";
import { DeleteBudget } from "@/components/budgets/DeleteBudget";
import { cn } from "@/lib/utils";

export const metadata = { title: "Budget · Budgety" };

function Stat({
  label,
  value,
  note,
  tone,
}: {
  label: string;
  value: string;
  note?: string;
  tone?: "good" | "bad";
}): ReactNode {
  return (
    <div className="flex flex-col gap-1 rounded-xl border p-4">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-lg font-semibold tabular-nums">{value}</span>
      {note ? (
        <span
          className={cn(
            "text-xs",
            tone === "bad" ? "text-destructive" : tone === "good" ? "text-primary" : "text-muted-foreground",
          )}
        >
          {note}
        </span>
      ) : null}
    </div>
  );
}

// S-11 budget editor / detail (F-13). Closed budgets are read-only.
export default async function BudgetPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ unallocated?: string; placed?: string }>;
}): Promise<ReactNode> {
  const { user, profile } = await requireAppUser();
  const [{ id }, { unallocated, placed }] = await Promise.all([params, searchParams]);
  if (!isUuid(id)) notFound();
  const [budget, locale] = await Promise.all([getBudget(getDb(), user.id, id), requestLocale()]);
  const dropped = Number(unallocated);
  const taken = Number(placed);
  if (!budget) notFound();
  const today = todayIn(profile.timezone);
  const status = effectiveStatus(budget.status, budget.endDate, today);
  const editable = status !== "closed";
  const money = (amount: string) => formatMoney(amount, budget.baseCurrency, locale);
  const savings = sumAmounts([budget.plannedIncome, `-${budget.plannedExpense}`]);
  const gap = sumAmounts([savings, `-${budget.savingsTarget}`]);
  const belowGoal = gap.startsWith("-");
  const overMax =
    budget.maxExpense !== null &&
    sumAmounts([budget.maxExpense, `-${budget.plannedExpense}`]).startsWith("-");
  // PL-02: the monthly plan, one row per category; details are part of its amount (D-148).
  const treeRows: TreeRow[] = budget.categories.map((c) => ({
    id: c.id,
    name: c.name,
    kind: c.kind,
    monthly: c.monthlyAmount === null ? "" : trimDecimal(c.monthlyAmount),
    detailMonthly: fromCents(
      detailMonthlyCents(
        c.items.filter((i) => !i.isCategoryLine),
        budget.startDate,
        budget.endDate,
      ),
    ),
  }));
  const goalMonthly = fromCents(
    Math.round(toCents(budget.savingsTarget) / monthsDue(budget.startDate, budget.endDate)),
  );
  const underMin =
    budget.minIncome !== null && sumAmounts([budget.plannedIncome, `-${budget.minIncome}`]).startsWith("-");

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <EntityPageHeader
          backHref="/budgets"
          backLabel="Budgets"
          title={budget.name}
          subtitle={
            <span className="flex flex-wrap items-center gap-2">
              {formatDate(budget.startDate, locale)} – {formatDate(budget.endDate, locale)} ·{" "}
              {budget.baseCurrency}
              <BudgetStatusBadge status={status} />
            </span>
          }
        />
        {editable ? (
          <Link
            href={`/budgets/${budget.id}/items/new`}
            className={cn(buttonVariants(), "self-start sm:self-auto")}
          >
            <PlusIcon aria-hidden />
            Add detail
          </Link>
        ) : null}
      </div>

      {budget.status === "draft" ? (
        <DraftBanner budgetId={budget.id} summary={budget.rationale?.summary ?? null} />
      ) : null}

      {dropped > 0 ? <FormMessage tone="success" message={BUDGET_MESSAGES.unallocated(dropped)} /> : null}
      {taken > 0 ? <FormMessage tone="success" message={BUDGET_MESSAGES.placed(taken)} /> : null}

      <div className="grid gap-3 sm:grid-cols-3" aria-label="Plan summary">
        <Stat
          label="Planned income"
          value={money(budget.plannedIncome)}
          note={budget.minIncome ? `Minimum ${money(budget.minIncome)}` : undefined}
          tone={underMin ? "bad" : undefined}
        />
        <Stat
          label="Planned expenses"
          value={money(budget.plannedExpense)}
          note={budget.maxExpense ? `Maximum ${money(budget.maxExpense)}` : undefined}
          tone={overMax ? "bad" : undefined}
        />
        <Stat
          label="Planned savings"
          value={money(savings)}
          note={
            belowGoal
              ? `${money(gap.slice(1))} short of the ${money(budget.savingsTarget)} goal`
              : `Meets the ${money(budget.savingsTarget)} goal`
          }
          tone={belowGoal ? "bad" : "good"}
        />
      </div>

      <BudgetTree
        budgetId={budget.id}
        currency={budget.baseCurrency}
        locale={locale}
        rows={treeRows}
        goalMonthly={goalMonthly}
        editable={editable}
      />

      <BudgetCategories
        budget={budget}
        kind="income"
        categories={budget.categories}
        locale={locale}
        today={today}
        editable={editable}
        rationales={budget.rationale?.categories}
      />
      <BudgetCategories
        budget={budget}
        kind="expense"
        categories={budget.categories}
        locale={locale}
        today={today}
        editable={editable}
        rationales={budget.rationale?.categories}
      />

      {editable ? (
        <>
          <Section id="budget-details" title="Details and goal">
            <BudgetForm
              action={saveBudgetAction}
              id={budget.id}
              currencies={currencyOptions()}
              defaults={{
                name: budget.name,
                startDate: budget.startDate,
                endDate: budget.endDate,
                baseCurrency: budget.baseCurrency,
                savingsTarget: trimDecimal(budget.savingsTarget),
                minIncome: budget.minIncome ? trimDecimal(budget.minIncome) : "",
                maxExpense: budget.maxExpense ? trimDecimal(budget.maxExpense) : "",
              }}
              submitLabel="Save changes"
              cancelHref="/budgets"
            />
          </Section>
          <Section id="budget-delete" title="Delete budget">
            <DeleteBudget id={budget.id} name={budget.name} />
          </Section>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">This budget is closed. Closed budgets are read-only.</p>
      )}
    </div>
  );
}
