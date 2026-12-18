import type { ReactNode } from "react";
import { CircleAlertIcon, CircleCheckIcon, FileBarChartIcon } from "lucide-react";
import {
  NO_DATA,
  type R1,
  type R2,
  type R3,
  type R4,
  type R5,
  type R6,
  type R7,
  type Report,
} from "@/lib/domain/reports";
import { formatDate } from "@/lib/domain/dates";
import { formatMoney } from "@/lib/domain/entities";
import { monthLabel, percent } from "@/components/charts/format";
import { SeriesBarChart } from "@/components/charts/SeriesBarChart";
import { MoneyFlowChart } from "@/components/charts/MoneyFlowChart";
import { ReportTable, type Row } from "@/components/reports/ReportTable";
import { BucketLegend, BucketStrip } from "@/components/reports/BucketStrip";
import { bucketLabel, ON_PLAN, timingText } from "@/components/reports/bucketScale";
import { BrandIcon } from "@/components/entities/BrandIcon";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type Format = { currency: string; locale: string };

function Tiles({ items }: { items: { label: string; value: string; note?: ReactNode }[] }): ReactNode {
  return (
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="report-totals">
      {items.map((item) => (
        <div key={item.label} className="flex flex-col gap-1 rounded-lg border p-3">
          <dt className="text-xs text-muted-foreground">{item.label}</dt>
          <dd className="text-lg font-semibold tabular-nums">{item.value}</dd>
          {item.note ? <dd className="text-xs text-muted-foreground">{item.note}</dd> : null}
        </div>
      ))}
    </dl>
  );
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2 className="text-base">{title}</h2>
        </CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">{children}</CardContent>
    </Card>
  );
}

function Met({ met, label }: { met: boolean; label: string }): ReactNode {
  const Icon = met ? CircleCheckIcon : CircleAlertIcon;
  return (
    <span
      className={
        met ? "inline-flex items-center gap-1 text-success" : "inline-flex items-center gap-1 text-warning"
      }
    >
      <Icon aria-hidden className="size-3.5" />
      {label}
    </span>
  );
}

// AC-22.3.
export function NoData(): ReactNode {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed p-10 text-center">
      <FileBarChartIcon aria-hidden className="size-8 text-muted-foreground" />
      <p className="font-medium">{NO_DATA}</p>
      <p className="max-w-sm text-sm text-muted-foreground">Try another date range or budget.</p>
    </div>
  );
}

const signed = (amount: string, f: Format) =>
  new Intl.NumberFormat(f.locale, {
    style: "currency",
    currency: f.currency,
    signDisplay: "exceptZero",
  }).format(Number(amount));

function BudgetVsActual({ report, f }: { report: R1; f: Format }): ReactNode {
  const money = (a: string) => formatMoney(a, f.currency, f.locale);
  const { income, expense } = report.totals;
  const expenses = report.categories.filter((c) => c.kind === "expense");
  const rows: Row[] = report.categories.flatMap((c) => [
    {
      id: c.id,
      emphasis: "group" as const,
      cells: {
        name: c.name,
        expected: money(c.expected),
        real: money(c.real),
        difference: signed(c.difference, f),
      },
    },
    ...c.items.map((i) => ({
      id: i.id,
      cells: {
        name: (
          <span className="flex items-center gap-2 pl-4 font-normal">
            {i.brand ? <BrandIcon name={i.brand.name} domain={i.brand.domain} size="xs" /> : null}
            {i.name}
          </span>
        ),
        expected: money(i.expected),
        real: money(i.real),
        difference: signed(i.difference, f),
      },
    })),
  ]);
  return (
    <>
      <Tiles
        items={[
          { label: "Income received", value: money(income.real), note: `Expected ${money(income.expected)}` },
          { label: "Income difference", value: signed(income.difference, f) },
          { label: "Expenses paid", value: money(expense.real), note: `Expected ${money(expense.expected)}` },
          { label: "Expense difference", value: signed(expense.difference, f) },
        ]}
      />
      <Section title="Expenses by category" description="Expected and real amounts in the range.">
        <SeriesBarChart
          title="Expected and real expenses by category"
          layout="bars"
          format="money"
          {...f}
          series={[
            { key: "expected", label: "Expected", color: "chart-plan" },
            { key: "real", label: "Real", color: "chart-3" },
          ]}
          data={expenses.map((c) => ({ label: c.name, expected: Number(c.expected), real: Number(c.real) }))}
        />
        <ReportTable
          caption="Budget vs actual by category and item"
          columns={[
            { key: "name", label: "Category / item" },
            { key: "expected", label: "Expected", numeric: true },
            { key: "real", label: "Real", numeric: true },
            { key: "difference", label: "Difference", numeric: true },
          ]}
          rows={rows}
        />
      </Section>
    </>
  );
}

function BucketExecutionView({ report, f }: { report: R2; f: Format }): ReactNode {
  const money = (a: string) => formatMoney(a, f.currency, f.locale);
  const date = (d: string | null) => (d ? formatDate(d, f.locale) : "—");
  const buckets = report.items.flatMap((i) => i.buckets);
  const scored = buckets.filter((b) => b.accuracy !== null);
  const timed = buckets.filter((b) => b.timingDays !== null);
  const avg = (values: number[]) =>
    values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
  const avgTiming = avg(timed.map((b) => b.timingDays ?? 0));
  const onPlan = scored.filter((b) => Math.abs(b.accuracy ?? 0) <= ON_PLAN).length;
  const groups = (["income", "expense"] as const)
    .map((kind) => ({ kind, items: report.items.filter((i) => i.kind === kind) }))
    .filter((g) => g.items.length > 0);
  return (
    <>
      <Tiles
        items={[
          {
            label: "On plan",
            value: `${onPlan} of ${scored.length}`,
            note: "Buckets within ±2% of expected",
          },
          {
            label: "Average amount gap",
            value: percent(avg(scored.map((b) => Math.abs(b.accuracy ?? 0))), f.locale),
          },
          {
            label: "Average timing",
            value: timingText(avgTiming === null ? null : Math.round(avgTiming)),
          },
          { label: "Not due yet", value: String(buckets.filter((b) => b.notDue).length) },
        ]}
      />
      <BucketLegend unplanned={buckets.some((b) => !b.notDue && b.accuracy === null)} />
      {groups.map((group) => (
        <Section key={group.kind} title={group.kind === "income" ? "Income" : "Expenses"}>
          <ul className="flex flex-col divide-y" data-testid="bucket-items">
            {group.items.map((item) => {
              const scoredItem = item.buckets.filter((b) => b.accuracy !== null);
              const gap = avg(scoredItem.map((b) => Math.abs(b.accuracy ?? 0)));
              const timing = avg(item.buckets.flatMap((b) => (b.timingDays === null ? [] : [b.timingDays])));
              const hit = scoredItem.filter((b) => Math.abs(b.accuracy ?? 0) <= ON_PLAN).length;
              return (
                <li key={item.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="grid items-center gap-x-4 gap-y-2 sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)_8.5rem]">
                    <div className="flex items-center gap-2.5">
                      {item.brand ? (
                        <BrandIcon name={item.brand.name} domain={item.brand.domain} size="xs" />
                      ) : null}
                      <div className="flex min-w-0 flex-col">
                        <span className="truncate font-medium">{item.name}</span>
                        <span className="truncate text-xs text-muted-foreground">{item.category}</span>
                      </div>
                    </div>
                    <BucketStrip buckets={item.buckets} currency={f.currency} locale={f.locale} />
                    <p className="flex flex-col text-xs text-muted-foreground sm:text-right">
                      <span>
                        <span className="font-medium text-foreground tabular-nums">
                          {hit}/{scoredItem.length}
                        </span>{" "}
                        on plan · {percent(gap, f.locale)} off
                      </span>
                      <span>{timingText(timing === null ? null : Math.round(timing))} on average</span>
                    </p>
                  </div>
                  <details className="group mt-1.5">
                    <summary className="w-fit cursor-pointer text-xs text-muted-foreground hover:text-foreground">
                      Show buckets
                    </summary>
                    <div className="pt-2">
                      <ReportTable
                        caption={`Buckets of ${item.name}`}
                        columns={[
                          { key: "period", label: "Period" },
                          { key: "expected", label: "Expected", numeric: true },
                          { key: "expectedDate", label: "Expected date" },
                          { key: "real", label: "Real", numeric: true },
                          { key: "realDate", label: "Real date" },
                          { key: "accuracy", label: "Amount accuracy", numeric: true },
                          { key: "timing", label: "Timing", numeric: true },
                        ]}
                        rows={item.buckets.map((b) => ({
                          id: b.id,
                          cells: {
                            period: bucketLabel(b, f.locale),
                            expected: money(b.expected),
                            expectedDate: date(b.expectedDate),
                            real: money(b.real),
                            realDate: date(b.realDate),
                            accuracy: b.notDue
                              ? "Not due"
                              : b.accuracy === null
                                ? "—"
                                : percent(b.accuracy, f.locale, true),
                            timing: timingText(b.timingDays),
                          },
                        }))}
                      />
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
        </Section>
      ))}
    </>
  );
}

function MonthlyTrend({ report, f }: { report: R3; f: Format }): ReactNode {
  const money = (a: string) => formatMoney(a, f.currency, f.locale);
  return (
    <>
      <Tiles
        items={[
          { label: "Income", value: money(report.totals.income) },
          { label: "Expenses", value: money(report.totals.expense) },
          { label: "Net", value: signed(report.totals.net, f) },
        ]}
      />
      <Section title="Income and expenses by month">
        <MonthlyChart months={report.months} f={f} />
        <ReportTable
          caption="Income and expenses by month"
          columns={[
            { key: "month", label: "Month" },
            { key: "income", label: "Income", numeric: true },
            { key: "expense", label: "Expenses", numeric: true },
            { key: "net", label: "Net", numeric: true },
          ]}
          rows={[
            ...report.months.map((m) => ({
              id: m.month,
              cells: {
                month: monthLabel(m.month, f.locale, "long"),
                income: money(m.income),
                expense: money(m.expense),
                net: signed(m.net, f),
              },
            })),
            {
              id: "total",
              emphasis: "total" as const,
              cells: {
                month: "Total",
                income: money(report.totals.income),
                expense: money(report.totals.expense),
                net: signed(report.totals.net, f),
              },
            },
          ]}
        />
      </Section>
    </>
  );
}

// Shared with the dashboard (AC-21.4): income teal, expenses orange, everywhere.
export function MonthlyChart({ months, f }: { months: R3["months"]; f: Format }): ReactNode {
  return (
    <SeriesBarChart
      title="Income and expenses by month"
      format="money"
      {...f}
      series={[
        { key: "income", label: "Income", color: "chart-1" },
        { key: "expense", label: "Expenses", color: "chart-2" },
      ]}
      data={months.map((m) => ({
        label: monthLabel(m.month, f.locale),
        income: Number(m.income),
        expense: Number(m.expense),
      }))}
    />
  );
}

function SavingsAndGoal({ report, f }: { report: R4; f: Format }): ReactNode {
  const money = (a: string) => formatMoney(a, f.currency, f.locale);
  const { goal } = report;
  return (
    <>
      <Tiles
        items={[
          { label: "Saved", value: signed(goal.saved, f), note: `Target ${money(goal.target)}` },
          { label: "Goal reached", value: percent(goal.attainment, f.locale) },
          { label: "Savings rate", value: percent(report.rate, f.locale), note: "Share of income kept" },
          {
            label: "Goal limits",
            value: [goal.minIncome, goal.maxExpense].filter((l) => l && !l.met).length ? "Missed" : "Met",
            note: (
              <span className="flex flex-col gap-0.5">
                {goal.minIncome ? (
                  <Met met={goal.minIncome.met} label={`Minimum income ${money(goal.minIncome.limit)}`} />
                ) : null}
                {goal.maxExpense ? (
                  <Met met={goal.maxExpense.met} label={`Maximum expenses ${money(goal.maxExpense.limit)}`} />
                ) : null}
                {!goal.minIncome && !goal.maxExpense ? "No limits set" : null}
              </span>
            ),
          },
        ]}
      />
      <Section title="Savings by month" description="Saved so far, at the end of each month.">
        <SeriesBarChart
          title="Savings so far by month"
          format="money"
          {...f}
          series={[{ key: "saved", label: "Saved so far", color: "chart-1" }]}
          data={report.months.map((m) => ({ label: monthLabel(m.month, f.locale), saved: Number(m.saved) }))}
        />
        <ReportTable
          caption="Savings by month"
          columns={[
            { key: "month", label: "Month" },
            { key: "income", label: "Income", numeric: true },
            { key: "expense", label: "Expenses", numeric: true },
            { key: "net", label: "Saved", numeric: true },
            { key: "rate", label: "Savings rate", numeric: true },
            { key: "saved", label: "Saved so far", numeric: true },
          ]}
          rows={report.months.map((m) => ({
            id: m.month,
            cells: {
              month: monthLabel(m.month, f.locale, "long"),
              income: money(m.income),
              expense: money(m.expense),
              net: signed(m.net, f),
              rate: percent(m.rate, f.locale),
              saved: signed(m.saved, f),
            },
          }))}
        />
      </Section>
    </>
  );
}

function SpendingShare({ report, f }: { report: R5; f: Format }): ReactNode {
  const money = (a: string) => formatMoney(a, f.currency, f.locale);
  return (
    <>
      <Tiles
        items={report.groups.map((g) => ({
          label: g.label,
          value: percent(g.share, f.locale),
          note: `${money(g.amount)} · rule ${percent(g.target, f.locale)}`,
        }))}
      />
      <Section
        title="Needs, wants and savings"
        description={
          report.base === "income"
            ? `Share of income received (${money(report.total)}). Savings include income not spent.`
            : `Share of spending (${money(report.total)}): no income was received in this range.`
        }
      >
        <SeriesBarChart
          title="Spending share against the 50/30/20 rule"
          layout="bars"
          format="percent"
          {...f}
          series={[
            { key: "share", label: "Your share", color: "chart-3" },
            { key: "target", label: "50/30/20 rule", color: "chart-plan" },
          ]}
          data={report.groups.map((g) => ({ label: g.label, share: g.share, target: g.target }))}
        />
        <ReportTable
          caption="Needs, wants and savings"
          columns={[
            { key: "group", label: "Group" },
            { key: "amount", label: "Amount", numeric: true },
            { key: "share", label: "Share", numeric: true },
            { key: "target", label: "Rule", numeric: true },
          ]}
          rows={report.groups.map((g) => ({
            id: g.key,
            cells: {
              group: g.label,
              amount: money(g.amount),
              share: percent(g.share, f.locale),
              target: percent(g.target, f.locale),
            },
          }))}
        />
        {report.unmapped.length ? (
          <p className="text-sm text-muted-foreground" data-testid="report-unmapped">
            Not counted (no needs/wants/savings group):{" "}
            {report.unmapped.map((c) => `${c.name} ${money(c.amount)}`).join(", ")}. Set a group on the
            category in its budget.
          </p>
        ) : null}
      </Section>
    </>
  );
}

function CashFlow({ report, f }: { report: R6; f: Format }): ReactNode {
  const money = (a: string) => formatMoney(a, f.currency, f.locale);
  const t = report.totals;
  return (
    <>
      <Tiles
        items={[
          { label: "Money in", value: money(t.moneyIn) },
          { label: "Money out", value: money(t.moneyOut) },
          { label: "Transfers", value: money(t.transfersOut), note: "Between your accounts" },
          { label: "Net", value: signed(t.net, f) },
        ]}
      />
      <Section
        title="Money in and out by account"
        description="Every confirmed transaction, allocated or not."
      >
        <SeriesBarChart
          title="Money in and out by account"
          layout="bars"
          format="money"
          {...f}
          series={[
            { key: "moneyIn", label: "Money in", color: "chart-1" },
            { key: "moneyOut", label: "Money out", color: "chart-2" },
          ]}
          data={report.accounts.map((a) => ({
            label: a.name,
            moneyIn: Number(a.moneyIn) + Number(a.transfersIn),
            moneyOut: Number(a.moneyOut) + Number(a.transfersOut),
          }))}
        />
        <ReportTable
          caption="Cash flow by account"
          columns={[
            { key: "name", label: "Account" },
            { key: "moneyIn", label: "Income", numeric: true },
            { key: "moneyOut", label: "Expenses", numeric: true },
            { key: "transfersIn", label: "Transfers in", numeric: true },
            { key: "transfersOut", label: "Transfers out", numeric: true },
            { key: "net", label: "Net", numeric: true },
          ]}
          rows={[
            ...report.accounts.map((a) => ({
              id: a.id,
              cells: {
                name: (
                  <span className="flex items-center gap-2">
                    <BrandIcon name={a.name} domain={a.domain} brand={a.institution} size="xs" />
                    {a.name}
                  </span>
                ),
                moneyIn: money(a.moneyIn),
                moneyOut: money(a.moneyOut),
                transfersIn: money(a.transfersIn),
                transfersOut: money(a.transfersOut),
                net: signed(a.net, f),
              },
            })),
            {
              id: "total",
              emphasis: "total" as const,
              cells: {
                name: "Total",
                moneyIn: money(t.moneyIn),
                moneyOut: money(t.moneyOut),
                transfersIn: money(t.transfersIn),
                transfersOut: money(t.transfersOut),
                net: signed(t.net, f),
              },
            },
          ]}
        />
      </Section>
    </>
  );
}

function MoneyFlow({ report, f }: { report: R7; f: Format }): ReactNode {
  const money = (a: string) => formatMoney(a, f.currency, f.locale);
  const { income, expense, saved } = report.totals;
  const share = (a: string) => (Number(income) > 0 ? percent(Number(a) / Number(income), f.locale) : "—");
  const outflows = report.nodes.filter((n) => n.role === "expense" || n.role === "saved");
  const inflows = report.nodes.filter((n) => n.role === "income" || n.role === "shortfall");
  return (
    <>
      <Tiles
        items={[
          { label: "Came in", value: money(income) },
          { label: "Went out", value: money(expense), note: `${share(expense)} of income` },
          {
            label: Number(saved) >= 0 ? "Saved" : "Overspent",
            value: money(Number(saved) >= 0 ? saved : saved.replace("-", "")),
            note: Number(saved) >= 0 ? `${share(saved)} of income` : "Taken from savings",
          },
        ]}
      />
      <Section
        title="Where the money went"
        description="Bands are as wide as the amounts. Hover a band for its value."
      >
        <div className="-mx-2 overflow-x-auto px-2">
          <div className="min-w-[36rem]">
            <MoneyFlowChart report={report} title="Money flow from income to spending" {...f} />
          </div>
        </div>
        <ReportTable
          caption="Money flow"
          columns={[
            { key: "name", label: "Flow" },
            { key: "amount", label: "Amount", numeric: true },
            { key: "share", label: "Share of income", numeric: true },
          ]}
          rows={[
            ...inflows.map((n) => ({
              id: `in-${n.name}`,
              cells: { name: `${n.name} → Budget`, amount: money(n.amount), share: share(n.amount) },
            })),
            ...outflows.map((n) => ({
              id: `out-${n.name}`,
              cells: { name: `Budget → ${n.name}`, amount: money(n.amount), share: share(n.amount) },
            })),
          ]}
        />
      </Section>
    </>
  );
}

// S-21 (F-22): one report, in the budget's base currency (AC-22.1).
export function ReportView({ report, currency, locale }: { report: Report } & Format): ReactNode {
  if (report.empty) return <NoData />;
  const f = { currency, locale };
  switch (report.kind) {
    case "r1":
      return <BudgetVsActual report={report} f={f} />;
    case "r2":
      return <BucketExecutionView report={report} f={f} />;
    case "r3":
      return <MonthlyTrend report={report} f={f} />;
    case "r4":
      return <SavingsAndGoal report={report} f={f} />;
    case "r5":
      return <SpendingShare report={report} f={f} />;
    case "r6":
      return <CashFlow report={report} f={f} />;
    case "r7":
      return <MoneyFlow report={report} f={f} />;
  }
}
