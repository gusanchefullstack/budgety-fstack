import Link from "next/link";
import type { ReactNode } from "react";
import { BotIcon, FileUpIcon, WalletIcon } from "lucide-react";
import { requireAppUser } from "@/lib/auth/session";
import { requestLocale } from "@/lib/i18n/locale";
import {
  agentActivityText,
  agentPaths,
  dashboardFigures,
  RECENT_ACTIVITY_LIMIT,
  recentActivity,
} from "@/lib/domain/dashboard";
import { recentAgentResults } from "@/lib/data/agentResults";
import { activeAlerts, needsReviewDismissedAt } from "@/lib/data/alerts";
import { recentImports } from "@/lib/data/imports";
import type { AlertView } from "@/lib/domain/agentViews";
import { formatDate } from "@/lib/domain/dates";
import { formatMoney } from "@/lib/domain/entities";
import { transactionTitle } from "@/lib/domain/transactions";
import { getDb } from "@/lib/data/db";
import { getDashboardBudget } from "@/lib/data/dashboard";
import { countTransactions, recentTransactions } from "@/lib/data/transactions";
import { todayIn } from "@/lib/domain/dates";
import { StatCard } from "@/components/dashboard/StatCard";
import { ProgressBar } from "@/components/dashboard/ProgressBar";
import { DashboardCharts } from "@/components/dashboard/DashboardCharts";
import { budgetVsActual, defaultRangeEnd, monthlyTrend } from "@/lib/domain/reports";
import { allocatedTo } from "@/lib/data/reports";
import { TransactionAmount } from "@/components/transactions/TransactionAmount";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AlertsCard } from "@/components/dashboard/AlertsCard";

export const metadata = { title: "Dashboard · Budgety" };

// S-08 (F-21): the budget covering today, figures in its base currency (AC-21.1, AC-21.2), charts (AC-21.4).
// Alerts (F-28): Analyzer warnings and the live Needs-review count (AC-28.1, D-117).
export default async function DashboardPage(): Promise<ReactNode> {
  const { user, profile } = await requireAppUser();
  const today = todayIn(profile.timezone);
  const db = getDb();
  const [locale, budget, counts, recentTx, imports, agentRuns, alerts, reviewDismissed] = await Promise.all([
    requestLocale(),
    getDashboardBudget(db, user.id, today),
    countTransactions(db, user.id),
    recentTransactions(db, user.id, RECENT_ACTIVITY_LIMIT),
    recentImports(db, user.id, RECENT_ACTIVITY_LIMIT),
    recentAgentResults(db, user.id, RECENT_ACTIVITY_LIMIT),
    activeAlerts(db, user.id),
    needsReviewDismissedAt(db, user.id),
  ]);
  const recent = recentActivity(recentTx, imports, RECENT_ACTIVITY_LIMIT, agentRuns);

  const needsReview = counts.review;
  const allAlerts: AlertView[] = [
    ...(needsReview > reviewDismissed
      ? [
          {
            id: "needs-review",
            kind: "needs_review" as const,
            level: "info" as const,
            title:
              needsReview === 1 ? "1 transaction needs review" : `${needsReview} transactions need review`,
            body: "Approve the suggested item or pick one yourself.",
            href: "/transactions?tab=review",
            createdAt: new Date(),
          },
        ]
      : []),
    ...alerts,
  ];
  const alertsCard = (
    <AlertsCard enabled={profile.alertsInApp} alerts={allAlerts} needsReviewCount={needsReview} />
  );

  if (!budget) {
    return (
      <div className="flex flex-col gap-6">
        <section className="flex flex-col items-center gap-4 rounded-lg border border-dashed p-10 text-center">
          <WalletIcon aria-hidden className="size-10 text-muted-foreground" />
          <h1 className="text-2xl font-semibold">Welcome to Budgety</h1>
          <p className="max-w-md text-sm text-muted-foreground">
            Plan what you expect to earn and spend, then record transactions to see how you&apos;re doing.
          </p>
          <Link href="/budgets/new" className={buttonVariants()}>
            Create your first budget
          </Link>
        </section>
        {/* D-138: offers don't need a budget; with no alerts the welcome stays alone. */}
        {profile.alertsInApp && allAlerts.length > 0 ? alertsCard : null}
      </div>
    );
  }

  const figures = dashboardFigures(budget, today);
  // AC-21.4: the budget so far, as the reports default to (all of it before it starts or once it ends).
  const chartRange = { from: budget.startDate, to: defaultRangeEnd(budget, today) };
  const allocated = await allocatedTo(db, user.id, budget.id, chartRange);
  const money = (amount: string) => formatMoney(amount, budget.baseCurrency, locale);
  const num = Number;
  const plannedLabel =
    budget.startDate <= today && today <= budget.endDate ? "Plan through this month" : "Plan to date";

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <p className="text-sm text-muted-foreground">
          <Link href={`/budgets/${budget.id}`} className="underline-offset-4 hover:underline">
            {budget.name}
          </Link>{" "}
          · {formatDate(budget.startDate, locale)} – {formatDate(budget.endDate, locale)} ·{" "}
          {budget.baseCurrency}
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <StatCard
          title="Savings goal"
          actual={money(figures.goal.saved)}
          planned={money(figures.goal.target)}
          plannedLabel="Target"
          value={Math.max(0, num(figures.goal.saved))}
          max={num(figures.goal.target)}
          overPlan={false}
        />
        <StatCard
          title="Income"
          actual={money(figures.income.actual)}
          planned={money(figures.income.planned)}
          plannedLabel={plannedLabel}
          value={num(figures.income.actual)}
          max={num(figures.income.planned)}
          overPlan={false}
        />
        <StatCard
          title="Expenses"
          actual={money(figures.expense.actual)}
          planned={money(figures.expense.planned)}
          plannedLabel={plannedLabel}
          value={num(figures.expense.actual)}
          max={num(figures.expense.planned)}
          overPlan={num(figures.expense.actual) > num(figures.expense.planned)}
        />
      </div>

      {figures.maxExpense || figures.minIncome ? (
        <Card>
          <CardHeader>
            <CardTitle>Goal limits</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4 text-sm">
            {figures.minIncome ? (
              <div className="flex flex-col gap-1.5">
                <span className="flex justify-between gap-4">
                  <span>Minimum income</span>
                  <span className="tabular-nums">
                    {money(figures.minIncome.actual)} / {money(figures.minIncome.limit)}
                  </span>
                </span>
                <ProgressBar
                  value={num(figures.minIncome.actual)}
                  max={num(figures.minIncome.limit)}
                  label="Income against the minimum"
                  tone="primary"
                />
              </div>
            ) : null}
            {figures.maxExpense ? (
              <div className="flex flex-col gap-1.5">
                <span className="flex justify-between gap-4">
                  <span>Maximum expenses</span>
                  <span className="tabular-nums">
                    {money(figures.maxExpense.actual)} / {money(figures.maxExpense.limit)}
                  </span>
                </span>
                <ProgressBar
                  value={num(figures.maxExpense.actual)}
                  max={num(figures.maxExpense.limit)}
                  label="Expenses against the maximum"
                  tone={
                    num(figures.maxExpense.actual) > num(figures.maxExpense.limit) ? "warning" : "primary"
                  }
                />
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      <DashboardCharts
        trend={monthlyTrend({ range: chartRange, allocated })}
        byCategory={budgetVsActual({ budget, range: chartRange })}
        currency={budget.baseCurrency}
        locale={locale}
      />

      <div className="grid gap-4 lg:grid-cols-2">
        {alertsCard}
        <Card>
          <CardHeader>
            <CardTitle>Over budget</CardTitle>
          </CardHeader>
          <CardContent>
            {figures.overBudget.length === 0 ? (
              <p className="text-sm text-muted-foreground">Every expense is within plan so far.</p>
            ) : (
              <ul className="flex flex-col gap-2 text-sm" aria-label="Over-budget items">
                {figures.overBudget.map((item) => (
                  <li key={item.itemId} className="flex justify-between gap-4">
                    <span className="flex flex-col">
                      <span>{item.name}</span>
                      <span className="text-xs text-muted-foreground">{item.category}</span>
                    </span>
                    <span className="text-right tabular-nums">
                      <span className="text-warning">{money(item.actual)}</span> / {money(item.planned)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Recent activity</CardTitle>
        </CardHeader>
        <CardContent>
          {recent.length === 0 ? (
            <p className="text-sm text-muted-foreground">No activity yet.</p>
          ) : (
            <ul className="divide-y divide-border text-sm" aria-label="Recent activity">
              {recent.map((event) =>
                event.kind === "agent" ? (
                  <li key={`agent-${event.agent.agent}-${event.at.getTime()}`}>
                    <Link
                      href={agentPaths[event.agent.agent]}
                      className="flex items-center justify-between gap-4 py-2 hover:bg-accent"
                      data-testid="activity-agent"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <BotIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                        <span className="flex min-w-0 flex-col">
                          <span className="truncate">{agentActivityText(event.agent)}</span>
                          <span className="text-xs text-muted-foreground">
                            {new Intl.DateTimeFormat(locale, {
                              dateStyle: "medium",
                              timeZone: profile.timezone ?? undefined,
                            }).format(event.at)}
                          </span>
                        </span>
                      </span>
                    </Link>
                  </li>
                ) : event.kind === "import" ? (
                  <li key={`import-${event.import.id}`}>
                    <Link
                      href={`/import/${event.import.id}`}
                      className="flex items-center justify-between gap-4 py-2 hover:bg-accent"
                      data-testid="activity-import"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <FileUpIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                        <span className="flex min-w-0 flex-col">
                          <span className="truncate">Imported {event.import.fileName}</span>
                          <span className="text-xs text-muted-foreground">
                            {new Intl.DateTimeFormat(locale, {
                              dateStyle: "medium",
                              timeZone: profile.timezone ?? undefined,
                            }).format(event.at)}
                          </span>
                        </span>
                      </span>
                      <span className="text-right text-muted-foreground tabular-nums">
                        {event.import.imported === 1
                          ? "1 transaction"
                          : `${event.import.imported} transactions`}
                      </span>
                    </Link>
                  </li>
                ) : (
                  <li key={event.transaction.id}>
                    <Link
                      href={`/transactions/${event.transaction.id}`}
                      className="flex items-center justify-between gap-4 py-2 hover:bg-accent"
                    >
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate">{transactionTitle(event.transaction)}</span>
                        <span className="text-xs text-muted-foreground">
                          {formatDate(event.transaction.date, locale)}
                        </span>
                      </span>
                      <TransactionAmount tx={event.transaction} locale={locale} />
                    </Link>
                  </li>
                ),
              )}
            </ul>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
