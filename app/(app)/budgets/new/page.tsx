import type { ReactNode } from "react";
import { requireAppUser } from "@/lib/auth/session";
import { defaultBudgetDates } from "@/lib/domain/budgets";
import { todayIn } from "@/lib/domain/dates";
import { saveBudgetAction } from "@/actions/budgets";
import { BudgetForm } from "@/components/budgets/BudgetForm";
import { EntityPageHeader } from "@/components/entities/EntityPageHeader";
import { currencyOptions } from "@/components/entities/fieldSpecs";

export const metadata = { title: "New budget · Budgety" };

// S-10 (AC-13.1, AC-13.2): the period defaults to the rest of this year, or next year from Oct 1.
export default async function NewBudgetPage(): Promise<ReactNode> {
  const { profile } = await requireAppUser();
  const { start, end } = defaultBudgetDates(todayIn(profile.timezone));
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <EntityPageHeader backHref="/budgets" backLabel="Budgets" title="New budget" />
      <BudgetForm
        action={saveBudgetAction}
        withModes
        currencies={currencyOptions()}
        defaults={{
          startDate: start,
          endDate: end,
          baseCurrency: "USD",
          name: `Household ${start.slice(0, 4)}`,
        }}
        submitLabel="Create budget"
        cancelHref="/budgets"
      />
    </div>
  );
}
