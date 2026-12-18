import type { ReactNode } from "react";
import type { R1, R3 } from "@/lib/domain/reports";
import { MonthlyChart } from "@/components/reports/ReportView";
import { SeriesBarChart } from "@/components/charts/SeriesBarChart";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type DashboardChartsProps = { trend: R3; byCategory: R1; currency: string; locale: string };

// AC-21.4: monthly income vs expense, and expected vs real by category, for the dashboard's budget so far.
// Same colours as the reports: income teal, expenses orange, plan grey, real blue.
export function DashboardCharts({ trend, byCategory, currency, locale }: DashboardChartsProps): ReactNode {
  const f = { currency, locale };
  const expenses = byCategory.categories.filter((c) => c.kind === "expense");
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>
            <h2>Income and expenses</h2>
          </CardTitle>
          <CardDescription>By month, so far.</CardDescription>
        </CardHeader>
        <CardContent>
          <MonthlyChart months={trend.months} f={f} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>
            <h2>Expenses by category</h2>
          </CardTitle>
          <CardDescription>Expected and real, so far.</CardDescription>
        </CardHeader>
        <CardContent>
          <SeriesBarChart
            title="Expected and real expenses by category"
            layout="bars"
            format="money"
            {...f}
            series={[
              { key: "expected", label: "Expected", color: "chart-plan" },
              { key: "real", label: "Real", color: "chart-3" },
            ]}
            data={expenses.map((c) => ({
              label: c.name,
              expected: Number(c.expected),
              real: Number(c.real),
            }))}
          />
        </CardContent>
      </Card>
    </div>
  );
}
