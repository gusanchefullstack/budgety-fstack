import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { requireAppUser } from "@/lib/auth/session";
import { getDb } from "@/lib/data/db";
import { getProvider } from "@/lib/data/providers";
import { CATEGORY_LABELS } from "@/lib/domain/providers";
import { addressLine } from "@/lib/domain/entityForms";
import {
  deleteProviderRowAction,
  saveProviderAction,
  setProviderArchivedAction,
} from "@/actions/providerRows";
import { EntityForm } from "@/components/entities/EntityForm";
import { EntityDangerZone } from "@/components/entities/EntityDangerZone";
import { EntityPageHeader } from "@/components/entities/EntityPageHeader";
import { BrandIcon } from "@/components/entities/BrandIcon";
import { ArchivedBadge } from "@/components/entities/ArchivedBadge";
import { providerFields } from "@/components/entities/fieldSpecs";
import { Section } from "@/components/common/Section";
import { isUuid } from "@/lib/domain/ids";

export const metadata = { title: "Provider · Budgety" };

// S-19 (detail and edit)
export default async function ProviderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<ReactNode> {
  const { user } = await requireAppUser();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const row = await getProvider(getDb(), user.id, id);
  if (!row) notFound();

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <EntityPageHeader
        backHref="/providers"
        backLabel="Providers"
        title={row.name}
        icon={<BrandIcon name={row.name} domain={row.domain} size="lg" />}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            {CATEGORY_LABELS[row.category]}
            {row.currency ? ` · ${row.currency}` : ""}
            {row.archivedAt ? <ArchivedBadge /> : null}
          </span>
        }
      />
      <Section id="provider-details" title="Details">
        <EntityForm
          action={saveProviderAction}
          fields={providerFields()}
          id={row.id}
          defaults={{
            name: row.name,
            category: row.category,
            currency: row.currency ?? "",
            country: row.country ?? "",
            domain: row.domain ?? "",
            address: addressLine(row.address),
          }}
          submitLabel="Save changes"
          cancelHref="/providers"
        />
      </Section>
      <Section id="provider-manage" title="Archive or delete">
        <EntityDangerZone
          id={row.id}
          noun="provider"
          archived={row.archivedAt !== null}
          archiveAction={setProviderArchivedAction}
          deleteAction={deleteProviderRowAction}
        />
      </Section>
    </div>
  );
}
