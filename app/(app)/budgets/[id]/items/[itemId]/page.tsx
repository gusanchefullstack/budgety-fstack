import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { requireAppUser } from "@/lib/auth/session";
import { getDb } from "@/lib/data/db";
import { listSelectablePayors } from "@/lib/data/payors";
import { listSelectableProviders } from "@/lib/data/providers";
import { isUuid } from "@/lib/domain/ids";
import { getBudget } from "@/lib/data/budgets";
import { deleteItemAction, saveItemAction } from "@/actions/budgets";
import { ItemForm } from "@/components/budgets/ItemForm";
import { itemDefaults } from "@/components/budgets/itemDefaults";
import { EntityPageHeader } from "@/components/entities/EntityPageHeader";
import { Section } from "@/components/common/Section";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Edit item · Budgety" };

// S-11: edit an item; saving regenerates its buckets (AC-13.14).
export default async function EditItemPage({
  params,
}: {
  params: Promise<{ id: string; itemId: string }>;
}): Promise<ReactNode> {
  const { user } = await requireAppUser();
  const { id, itemId } = await params;
  if (!isUuid(id)) notFound();
  const db = getDb();
  const [budget, payors, providers] = await Promise.all([
    getBudget(db, user.id, id),
    listSelectablePayors(db, user.id),
    listSelectableProviders(db, user.id),
  ]);
  const item = budget?.categories.flatMap((c) => c.items).find((i) => i.id === itemId);
  if (!budget || !item) notFound();

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <EntityPageHeader backHref={`/budgets/${budget.id}`} backLabel={budget.name} title={item.name} />
      <ItemForm
        action={saveItemAction}
        id={item.id}
        budget={budget}
        categories={budget.categories.map((c) => ({ id: c.id, name: c.name, kind: c.kind }))}
        payors={payors.map((p) => ({ value: p.id, label: p.name }))}
        providers={providers.map((p) => ({ value: p.id, label: p.name }))}
        defaults={itemDefaults(item)}
        submitLabel="Save item"
      />
      <Section id="item-delete" title="Delete item">
        <form action={deleteItemAction} className="flex flex-col gap-3">
          <input type="hidden" name="budgetId" value={budget.id} />
          <input type="hidden" name="id" value={item.id} />
          <p className="text-sm text-muted-foreground">
            Its buckets are deleted; transactions in them stay, unallocated.
          </p>
          <Button type="submit" variant="destructive" className="self-start">
            Delete item
          </Button>
        </form>
      </Section>
    </div>
  );
}
