import type { ReactNode } from "react";
import { requireAppUser } from "@/lib/auth/session";
import { saveAccountAction } from "@/actions/accounts";
import { EntityForm } from "@/components/entities/EntityForm";
import { accountFields } from "@/components/entities/fieldSpecs";
import { EntityPageHeader } from "@/components/entities/EntityPageHeader";

export const metadata = { title: "Add account · Budgety" };

// S-15 (create)
export default async function NewAccountPage(): Promise<ReactNode> {
  await requireAppUser();
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <EntityPageHeader backHref="/accounts" backLabel="Accounts" title="Add account" />
      <EntityForm
        action={saveAccountAction}
        fields={accountFields()}
        defaults={{}}
        submitLabel="Save account"
        cancelHref="/accounts"
      />
    </div>
  );
}
