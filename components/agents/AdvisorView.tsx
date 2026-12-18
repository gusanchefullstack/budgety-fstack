import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRightIcon, TrendingUpIcon } from "lucide-react";
import type { AdviceView } from "@/lib/domain/agentViews";
import { formatMoney } from "@/lib/domain/entities";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ProgressBar } from "@/components/dashboard/ProgressBar";

// S-24 Advice tab (AC-25.1): ranked actions, each with its expected impact on the savings goal (by code) and the
// category/item it concerns. Nothing changes until the user acts (spec § 7.2).
export function AdvisorView({ advice, locale }: { advice: AdviceView; locale: string }): ReactNode {
  const money = (amount: string | number) => formatMoney(amount, advice.budget.currency, locale);
  const projected = Number(advice.projectedSavings);
  const target = Number(advice.savingsTarget);
  const total = advice.actions.reduce((sum, a) => sum + Number(a.impact), 0);
  const withActions = projected + total;
  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardDescription>Savings goal for {advice.budget.name}</CardDescription>
          <CardTitle className="text-2xl tabular-nums">
            {money(projected)}{" "}
            <span className="text-base font-normal text-muted-foreground">of {money(target)}</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <ProgressBar
            value={projected}
            max={target}
            label="Projected savings against the goal"
            tone={projected >= target ? "primary" : "warning"}
          />
          <p className="text-sm text-muted-foreground">
            {projected >= target
              ? "You're projected to meet the goal. The actions below add a margin."
              : advice.actions.length > 0
                ? `Projected ${money(target - projected)} short. Doing all ${advice.actions.length} actions would bring you to ${money(withActions)}.`
                : `Projected ${money(target - projected)} short.`}
          </p>
        </CardContent>
      </Card>

      {advice.actions.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Nothing to change right now: everything is running at or under plan.
        </p>
      ) : null}
      <ol className="flex flex-col gap-3" aria-label="Recommended actions">
        {advice.actions.map((action, index) => (
          <li key={action.id}>
            <Card>
              <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-start">
                <span
                  aria-hidden
                  className="flex size-7 shrink-0 items-center justify-center rounded-full bg-secondary text-sm font-semibold text-secondary-foreground"
                >
                  {index + 1}
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <h3 className="font-medium">{action.title}</h3>
                  <p className="text-sm text-muted-foreground">{action.detail}</p>
                  <p className="text-xs text-muted-foreground">
                    {action.category}
                    {action.item ? ` · ${action.item}` : ""}
                  </p>
                </div>
                <div className="flex shrink-0 flex-row items-center justify-between gap-3 sm:flex-col sm:items-end">
                  <span className="flex items-center gap-1 text-sm font-semibold text-primary tabular-nums">
                    <TrendingUpIcon aria-hidden className="size-4" />+{money(action.impact)}
                    <span className="sr-only"> to savings</span>
                  </span>
                  <Link
                    href={action.href}
                    className="flex items-center gap-1 text-sm text-primary underline-offset-4 hover:underline"
                  >
                    Open in budget
                    <ArrowRightIcon aria-hidden className="size-3.5" />
                  </Link>
                </div>
              </CardContent>
            </Card>
          </li>
        ))}
      </ol>
      <p className="text-xs text-muted-foreground">
        Impacts are estimates for the end of the budget. Nothing changes in your budget unless you edit it.
      </p>
    </div>
  );
}
