import type { ReactNode } from "react";
import { LightbulbIcon, TriangleAlertIcon } from "lucide-react";
import type { AnalysisFinding, AnalysisView as Analysis } from "@/lib/domain/agentViews";
import { formatDate } from "@/lib/domain/dates";
import { formatMoney } from "@/lib/domain/entities";
import { BrandIcon } from "@/components/entities/BrandIcon";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LevelChip, PaceBar } from "./PaceBar";

function Tile({ label, value, note }: { label: string; value: string; note: string }): ReactNode {
  return (
    <div className="flex flex-col gap-1 rounded-xl border p-4">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-lg font-semibold tabular-nums">{value}</span>
      <span className="text-xs text-muted-foreground">{note}</span>
    </div>
  );
}

function FindingRow({
  finding,
  money,
  withText,
}: {
  finding: AnalysisFinding;
  money: (a: string) => string;
  withText: boolean;
}): ReactNode {
  const name = finding.item ? `${finding.category} · ${finding.item}` : finding.category;
  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex items-center gap-3">
        <BrandIcon
          name={finding.counterparty?.name ?? finding.item ?? finding.category}
          domain={finding.counterparty?.domain ?? null}
          size="xs"
        />
        <span className="min-w-0 flex-1 truncate font-medium">{name}</span>
        <LevelChip level={finding.level} />
      </div>
      <PaceBar
        spentShare={finding.spentShare}
        elapsedShare={finding.elapsedShare}
        level={finding.level}
        label={name}
      />
      <p className="text-xs text-muted-foreground tabular-nums">
        {finding.kind === "income" ? "Received" : "Spent"} {money(finding.actual)} of {money(finding.planned)}
      </p>
      {withText && finding.text ? <p className="text-sm">{finding.text}</p> : null}
    </li>
  );
}

// S-22 (AC-23.1): execution vs plan in money and time, warnings and insights. Figures from code (AC-23.4).
export function AnalyzerView({ analysis, locale }: { analysis: Analysis; locale: string }): ReactNode {
  const money = (amount: string) => formatMoney(amount, analysis.budget.currency, locale);
  const { totals } = analysis;
  const share = (a: string, b: string) => (Number(b) > 0 ? Math.round((Number(a) / Number(b)) * 100) : 0);
  const income = analysis.categories.filter((c) => c.kind === "income");
  const expense = analysis.categories.filter((c) => c.kind === "expense");
  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm text-muted-foreground">
        {analysis.budget.name} · as of {formatDate(analysis.asOf, locale)} ·{" "}
        {Math.round(analysis.elapsedShare * 100)}% of the period gone
      </p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Execution summary">
        <Tile
          label="Income received"
          value={money(totals.income.actual)}
          note={`${share(totals.income.actual, totals.income.planned)}% of ${money(totals.income.planned)}`}
        />
        <Tile
          label="Expenses paid"
          value={money(totals.expense.actual)}
          note={`${share(totals.expense.actual, totals.expense.planned)}% of ${money(totals.expense.planned)}`}
        />
        <Tile
          label="Saved so far"
          value={money(totals.savings.actual)}
          note={`Goal ${money(totals.savings.target)} by the end`}
        />
        <Tile
          label="Spending per day"
          value={money(totals.burnRate.actualPerDay)}
          note={`Plan ${money(totals.burnRate.plannedPerDay)} a day`}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Summary</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm" data-testid="analysis-summary">
            {analysis.summary}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <TriangleAlertIcon aria-hidden className="size-4 text-warning" />
            Warnings
          </CardTitle>
          <CardDescription>Where spending is ahead of time, over plan, or income is behind.</CardDescription>
        </CardHeader>
        <CardContent>
          {analysis.warnings.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing to flag: everything is on pace.</p>
          ) : (
            <ul className="divide-y divide-border" aria-label="Warnings">
              {analysis.warnings.map((f) => (
                <FindingRow key={f.id} finding={f} money={money} withText />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        {[
          { title: "Income by category", rows: income },
          { title: "Expenses by category", rows: expense },
        ].map((group) => (
          <Card key={group.title}>
            <CardHeader>
              <CardTitle>{group.title}</CardTitle>
              <CardDescription>The bar is the share of the plan; the tick is the time gone.</CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="divide-y divide-border" aria-label={group.title}>
                {group.rows.map((f) => (
                  <FindingRow key={f.id} finding={f} money={money} withText={false} />
                ))}
              </ul>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <LightbulbIcon aria-hidden className="size-4 text-primary" />
            Insights
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="flex list-disc flex-col gap-2 pl-5 text-sm" aria-label="Insights">
            {analysis.insights.map((i) => (
              <li key={i.id}>{i.text}</li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
