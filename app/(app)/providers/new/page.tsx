import type { ReactNode } from "react";
import { requireAppUser } from "@/lib/auth/session";
import { saveProviderAction } from "@/actions/providerRows";
import { EntityForm } from "@/components/entities/EntityForm";
import { providerFields } from "@/components/entities/fieldSpecs";
import { EntityPageHeader } from "@/components/entities/EntityPageHeader";

export const metadata = { title: "Add provider · Budgety" };

// S-19 (create)
export default async function NewProviderPage(): Promise<ReactNode> {
  await requireAppUser();
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <EntityPageHeader backHref="/providers" backLabel="Providers" title="Add provider" />
      <EntityForm
        action={saveProviderAction}
        fields={providerFields()}
        defaults={{}}
        submitLabel="Save provider"
        cancelHref="/providers"
      />
    </div>
  );
}
