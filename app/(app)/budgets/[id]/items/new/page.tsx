import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { requireAppUser } from "@/lib/auth/session";
import { getDb } from "@/lib/data/db";
import { listSelectablePayors } from "@/lib/data/payors";
import { listSelectableProviders } from "@/lib/data/providers";
import { isUuid } from "@/lib/domain/ids";
import { getBudget } from "@/lib/data/budgets";
import { saveItemAction } from "@/actions/budgets";
import { ItemForm } from "@/components/budgets/ItemForm";
import { EntityPageHeader } from "@/components/entities/EntityPageHeader";

export const metadata = { title: "Add item · Budgety" };

// S-11: add an income or expense item. ?category= preselects the category it was added from.
export default async function NewItemPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ category?: string }>;
}): Promise<ReactNode> {
  const { user } = await requireAppUser();
  const [{ id }, { category }] = await Promise.all([params, searchParams]);
  if (!isUuid(id)) notFound();
  const db = getDb();
  const [budget, payors, providers] = await Promise.all([
    getBudget(db, user.id, id),
    listSelectablePayors(db, user.id),
    listSelectableProviders(db, user.id),
  ]);
  if (!budget) notFound();
  const preselected = budget.categories.find((c) => c.id === category)?.id ?? "";

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <EntityPageHeader backHref={`/budgets/${budget.id}`} backLabel={budget.name} title="Add item" />
      <ItemForm
        action={saveItemAction}
        budget={budget}
        categories={budget.categories.map((c) => ({ id: c.id, name: c.name, kind: c.kind }))}
        payors={payors.map((p) => ({ value: p.id, label: p.name }))}
        providers={providers.map((p) => ({ value: p.id, label: p.name }))}
        defaults={{ categoryId: preselected, startDate: budget.startDate, endDate: budget.endDate }}
        submitLabel="Add item"
      />
    </div>
  );
}
