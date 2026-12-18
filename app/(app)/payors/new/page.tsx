import type { ReactNode } from "react";
import { requireAppUser } from "@/lib/auth/session";
import { savePayorAction } from "@/actions/payors";
import { EntityForm } from "@/components/entities/EntityForm";
import { payorFields } from "@/components/entities/fieldSpecs";
import { EntityPageHeader } from "@/components/entities/EntityPageHeader";

export const metadata = { title: "Add payor · Budgety" };

// S-17 (create)
export default async function NewPayorPage(): Promise<ReactNode> {
  await requireAppUser();
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <EntityPageHeader backHref="/payors" backLabel="Payors" title="Add payor" />
      <EntityForm
        action={savePayorAction}
        fields={payorFields()}
        defaults={{}}
        submitLabel="Save payor"
        cancelHref="/payors"
      />
    </div>
  );
}
