import Link from "next/link";
import type { ReactNode } from "react";
import { SetupStep } from "@/components/onboarding/SetupStep";
import { buttonVariants } from "@/components/ui/button";
import { requireOnboardingPage } from "@/lib/auth/session";
import { getDb } from "@/lib/data/db";
import { countTransactions } from "@/lib/data/transactions";

export const metadata = { title: "Budget · Setup · Budgety" };

// D-147 / AC-05.11: the last setup step. Creating a budget finishes setup; it can also be left for later.
export default async function SetupBudgetPage(): Promise<ReactNode> {
  const { user } = await requireOnboardingPage("budget");
  const history = (await countTransactions(getDb(), user.id)).all > 0;
  return (
    <SetupStep
      step="budget"
      title="Plan your money"
      description="A budget sets how much goes to each category, month by month."
      continueLabel="Finish without a budget"
      skips
    >
      <div className="flex flex-col items-start gap-3 rounded-lg border p-6">
        <p className="text-sm">
          {history
            ? "Your imported transactions can suggest the categories and amounts to start from."
            : "Start from a suggestion or from scratch, and adjust the amounts as you go."}
        </p>
        <Link href="/budgets/new" className={buttonVariants({ variant: "default", size: "lg" })}>
          Create my budget
        </Link>
      </div>
    </SetupStep>
  );
}
