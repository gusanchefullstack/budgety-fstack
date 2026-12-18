"use client";

import type { ReactNode } from "react";
import { CircleCheckIcon, CircleAlertIcon } from "lucide-react";
import type { ForecastView as Forecast } from "@/lib/domain/agentViews";
import { formatDate } from "@/lib/domain/dates";
import { formatMoney } from "@/lib/domain/entities";
import { SeriesBarChart } from "@/components/charts/SeriesBarChart";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

function GoalTile({
  label,
  value,
  check,
}: {
  label: string;
  value: string;
  check: { ok: boolean; text: string } | null;
}): ReactNode {
  return (
    <div className="flex flex-col gap-1 rounded-xl border p-4">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-lg font-semibold tabular-nums">{value}</span>
      {check ? (
        <span className={cn("flex items-center gap-1 text-xs", check.ok ? "text-primary" : "text-warning")}>
          {check.ok ? (
            <CircleCheckIcon aria-hidden className="size-3.5" />
          ) : (
            <CircleAlertIcon aria-hidden className="size-3.5" />
          )}
          {check.text}
        </span>
      ) : null}
    </div>
  );
}

// S-23 (AC-24.1): projected end-of-period income, expense and savings vs the goal, by category, with the
// method summary. Projection by code, "plan adjusted by pace" (D-114); the model writes the method text.
export function ForecastView({ forecast, locale }: { forecast: Forecast; locale: string }): ReactNode {
  const currency = forecast.budget.currency;
  const money = (amount: string | number) => formatMoney(amount, currency, locale);
  const { projected, goal } = forecast;
  const n = Number;
  const savingsGap = n(projected.savings) - n(goal.savingsTarget);
  const end = formatDate(forecast.budget.endDate, locale);
  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm text-muted-foreground">
        {forecast.budget.name} · projected to {end}, from figures as of {formatDate(forecast.asOf, locale)}
      </p>
      <div className="grid gap-3 sm:grid-cols-3" aria-label="Projected totals">
        <GoalTile
          label="Projected income"
          value={money(projected.income)}
          check={
            goal.minIncome
              ? n(projected.income) >= n(goal.minIncome)
                ? { ok: true, text: `Above the ${money(goal.minIncome)} minimum` }
                : { ok: false, text: `${money(n(goal.minIncome) - n(projected.income))} under the minimum` }
              : null
          }
        />
        <GoalTile
          label="Projected expenses"
          value={money(projected.expense)}
          check={
            goal.maxExpense
              ? n(projected.expense) <= n(goal.maxExpense)
                ? { ok: true, text: `Within the ${money(goal.maxExpense)} maximum` }
                : { ok: false, text: `${money(n(projected.expense) - n(goal.maxExpense))} over the maximum` }
              : null
          }
        />
        <GoalTile
          label="Projected savings"
          value={money(projected.savings)}
          check={
            savingsGap >= 0
              ? { ok: true, text: `Meets the ${money(goal.savingsTarget)} goal` }
              : { ok: false, text: `${money(-savingsGap)} short of the ${money(goal.savingsTarget)} goal` }
          }
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {(["expense", "income"] as const).map((kind) => {
          const lines = forecast.lines.filter((l) => l.kind === kind);
          return (
            <Card key={kind}>
              <CardHeader>
                <CardTitle>{kind === "expense" ? "Expenses by category" : "Income by category"}</CardTitle>
                <CardDescription>Planned for the whole period vs projected.</CardDescription>
              </CardHeader>
              <CardContent>
                <SeriesBarChart
                  title={`Planned and projected ${kind === "expense" ? "expenses" : "income"} by category`}
                  layout="bars"
                  format="money"
                  currency={currency}
                  locale={locale}
                  series={[
                    { key: "planned", label: "Planned", color: "chart-plan" },
                    {
                      key: "projected",
                      label: "Projected",
                      color: kind === "expense" ? "chart-2" : "chart-1",
                    },
                  ]}
                  data={lines.map((l) => ({
                    label: l.category,
                    planned: n(l.planned),
                    projected: n(l.projected),
                  }))}
                />
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>By category</CardTitle>
        </CardHeader>
        <CardContent>
          <div
            className="overflow-x-auto rounded-md focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
            tabIndex={0}
            role="region"
            aria-label="Forecast by category table"
          >
            <table className="w-full min-w-[36rem] text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="py-2 font-medium">Category</th>
                  <th className="py-2 text-right font-medium">Planned</th>
                  <th className="py-2 text-right font-medium">So far</th>
                  <th className="py-2 text-right font-medium">Projected</th>
                  <th className="py-2 text-right font-medium">Difference</th>
                  <th className="py-2 text-right font-medium">Pace</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {forecast.lines.map((l) => {
                  const diff = n(l.projected) - n(l.planned);
                  const worse = l.kind === "expense" ? diff > 0 : diff < 0;
                  return (
                    <tr key={l.id} className="border-b last:border-0">
                      <th scope="row" className="py-2 text-left font-normal">
                        {l.category}
                        <span className="ml-2 text-xs text-muted-foreground">
                          {l.kind === "income" ? "Income" : "Expense"}
                        </span>
                      </th>
                      <td className="py-2 text-right">{money(l.planned)}</td>
                      <td className="py-2 text-right">{money(l.actualToDate)}</td>
                      <td className="py-2 text-right font-medium">{money(l.projected)}</td>
                      <td
                        className={cn("py-2 text-right", worse && Math.abs(diff) > 0.005 && "text-warning")}
                      >
                        {diff === 0 ? "—" : `${diff > 0 ? "+" : "−"}${money(Math.abs(diff))}`}
                      </td>
                      <td className="py-2 text-right">{Math.round(l.pace * 100)}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>How this was projected</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm" data-testid="forecast-method">
            {forecast.method}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
