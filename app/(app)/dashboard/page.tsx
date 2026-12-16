import Link from "next/link";
import type { ReactNode } from "react";
import { StatCard } from "@/components/dashboard/StatCard";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDate, formatMoney } from "@/lib/format";
import { mockDashboard as data } from "@/lib/mock/dashboard";

export default function DashboardPage(): ReactNode {
  const money = (amount: number): string => formatMoney(amount, data.currency);
  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <p className="text-sm text-muted-foreground">{data.budgetName}</p>
      </div>
      <Alert>
        <AlertDescription>Sample data: your real budget appears here once you create one.</AlertDescription>
      </Alert>

      <div className="grid gap-4 md:grid-cols-3">
        <StatCard
          title="Savings goal"
          actual={money(data.goal.saved)}
          planned={money(data.goal.target)}
          value={data.goal.saved}
          max={data.goal.target}
          overPlan={false}
        />
        <StatCard
          title="Income"
          actual={money(data.income.actual)}
          planned={money(data.income.planned)}
          value={data.income.actual}
          max={data.income.planned}
          overPlan={false}
        />
        <StatCard
          title="Expenses"
          actual={money(data.expenses.actual)}
          planned={money(data.expenses.planned)}
          value={data.expenses.actual}
          max={data.expenses.planned}
          overPlan={data.expenses.actual > data.expenses.planned}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Alerts</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-2 text-sm">
              {data.alerts.map((alert) => (
                <li key={alert.id}>{alert.text}</li>
              ))}
              <li>
                <Link href="/transactions" className="text-primary underline-offset-4 hover:underline">
                  {data.needsReview} transactions need review
                </Link>
              </li>
            </ul>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Over budget</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-2 text-sm">
              {data.overBudget.map((item) => (
                <li key={item.id} className="flex justify-between gap-4">
                  <span>{item.item}</span>
                  <span className="text-warning">
                    {money(item.actual)} / {money(item.planned)}
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Recent activity</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="divide-y divide-border text-sm">
            {data.recentActivity.map((activity) => (
              <li key={activity.id} className="flex items-center justify-between gap-4 py-2">
                <span className="flex flex-col">
                  <span>{activity.description}</span>
                  <span className="text-xs text-muted-foreground">{formatDate(activity.date)}</span>
                </span>
                <span className={activity.kind === "income" ? "text-success" : "text-foreground"}>
                  {activity.kind === "income" ? "+" : "−"}
                  {money(activity.amount)}
                </span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </section>
  );
}
