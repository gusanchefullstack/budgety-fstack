import type { ReactNode } from "react";
import { requireAppUser } from "@/lib/auth/session";
import { defaultBudgetDates } from "@/lib/domain/budgets";
import { todayIn } from "@/lib/domain/dates";
import { saveBudgetAction } from "@/actions/budgets";
import { BudgetForm } from "@/components/budgets/BudgetForm";
import { EntityPageHeader } from "@/components/entities/EntityPageHeader";
import { currencyOptions } from "@/components/entities/fieldSpecs";
import { assistedDraft } from "@/lib/data/assisted";
import { isOnboarding } from "@/lib/domain/onboarding";
import { getDb } from "@/lib/data/db";
import { enoughHistory } from "@/lib/domain/budgetTree";

export const metadata = { title: "New budget · Budgety" };

// S-10 (D-149, AC-13.2): the period defaults to the rest of this year, or next year from Oct 1.
export default async function NewBudgetPage(): Promise<ReactNode> {
  const { user, profile } = await requireAppUser();
  const today = todayIn(profile.timezone);
  const { start, end } = defaultBudgetDates(today);
  const assisted = await assistedDraft(getDb(), user.id, today);
  // D-147: opened from the last setup step, it leads back there.
  const back = isOnboarding(profile.onboardingStep)
    ? { href: "/onboarding/budget", label: "Setup" }
    : { href: "/budgets", label: "Budgets" };
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <EntityPageHeader backHref={back.href} backLabel={back.label} title="New budget" />
      <BudgetForm
        action={saveBudgetAction}
        start={{ history: enoughHistory(assisted) ? "enough" : "little", months: assisted?.months ?? 0 }}
        currencies={currencyOptions()}
        defaults={{
          startDate: start,
          endDate: end,
          baseCurrency: assisted?.currency ?? "USD",
          name: `Household ${start.slice(0, 4)}`,
        }}
        submitLabel="Create budget"
        cancelHref={back.href}
      />
    </div>
  );
}
