import type { ReactNode } from "react";
import { requireAppUser } from "@/lib/auth/session";
import { requestLocale } from "@/lib/i18n/locale";
import { formatDate } from "@/lib/domain/dates";
import { formatMoney } from "@/lib/domain/entities";
import { sampleDraft } from "@/lib/sample/agents";
import { BrandIcon } from "@/components/entities/BrandIcon";
import { EntityPageHeader } from "@/components/entities/EntityPageHeader";
import { BudgetStatusBadge } from "@/components/budgets/BudgetStatusBadge";
import { DraftBanner } from "@/components/budgets/DraftBanner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata = { title: "Draft budget · Budgety" };

const perYear = (frequency: string) =>
  frequency.startsWith("Twice a month")
    ? 24
    : frequency.startsWith("Weekly")
      ? 52
      : frequency.startsWith("Yearly")
        ? 1
        : 12;

// Sample preview of the Automatic Draft for the D-037 check. Once wired, the Draft opens in the budget editor
// (S-11) with this banner and the rationale under each category (AC-15.1, AC-15.2).
export default async function AutomaticDraftSamplePage(): Promise<ReactNode> {
  await requireAppUser();
  const locale = await requestLocale();
  const d = sampleDraft;
  const money = (a: string | number) => formatMoney(a, d.currency, locale);
  const total = (kind: "income" | "expense") =>
    d.categories
      .filter((c) => c.kind === kind)
      .flatMap((c) => c.items)
      .reduce((sum, item) => sum + Number(item.amount) * perYear(item.frequency), 0);
  const income = total("income");
  const expense = total("expense");
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      <EntityPageHeader
        backHref="/budgets"
        backLabel="Budgets"
        title={d.name}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            {formatDate(d.startDate, locale)} – {formatDate(d.endDate, locale)} · {d.currency}
            <BudgetStatusBadge status="draft" />
          </span>
        }
      />
      <DraftBanner summary={d.summary} />
      <div className="grid gap-3 sm:grid-cols-3" aria-label="Plan summary">
        {[
          { label: "Planned income", value: money(income), note: null },
          { label: "Planned expenses", value: money(expense), note: null },
          {
            label: "Planned savings",
            value: money(income - expense),
            note: `Goal proposed: ${money(d.savingsTarget)}`,
          },
        ].map((t) => (
          <div key={t.label} className="flex flex-col gap-1 rounded-xl border p-4">
            <span className="text-xs text-muted-foreground">{t.label}</span>
            <span className="text-lg font-semibold tabular-nums">{t.value}</span>
            {t.note ? <span className="text-xs text-muted-foreground">{t.note}</span> : null}
          </div>
        ))}
      </div>
      {(["income", "expense"] as const).map((kind) => (
        <section key={kind} className="flex flex-col gap-3" aria-labelledby={`draft-${kind}`}>
          <h2 id={`draft-${kind}`} className="text-lg font-semibold">
            {kind === "income" ? "Incomes" : "Expenses"}
          </h2>
          {d.categories
            .filter((c) => c.kind === kind)
            .map((category) => (
              <Card key={category.name}>
                <CardHeader>
                  <CardTitle>{category.name}</CardTitle>
                  <CardDescription data-testid="draft-rationale">{category.rationale}</CardDescription>
                </CardHeader>
                <CardContent>
                  <ul className="divide-y divide-border text-sm">
                    {category.items.map((item) => (
                      <li key={item.name} className="flex items-center gap-3 py-2">
                        <BrandIcon
                          name={item.counterparty?.name ?? item.name}
                          domain={item.counterparty?.domain ?? null}
                          size="xs"
                        />
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="font-medium">{item.name}</span>
                          <span className="text-xs text-muted-foreground">{item.frequency}</span>
                        </span>
                        <span className="tabular-nums">{money(item.amount)}</span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            ))}
        </section>
      ))}
    </div>
  );
}
