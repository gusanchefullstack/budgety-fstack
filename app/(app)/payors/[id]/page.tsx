import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { requireAppUser } from "@/lib/auth/session";
import { getDb } from "@/lib/data/db";
import { getPayor } from "@/lib/data/payors";
import { PAYOR_CATEGORY_LABELS } from "@/lib/domain/entities";
import { deletePayorRowAction, savePayorAction, setPayorArchivedAction } from "@/actions/payors";
import { EntityForm } from "@/components/entities/EntityForm";
import { EntityDangerZone } from "@/components/entities/EntityDangerZone";
import { EntityPageHeader } from "@/components/entities/EntityPageHeader";
import { BrandIcon } from "@/components/entities/BrandIcon";
import { ArchivedBadge } from "@/components/entities/ArchivedBadge";
import { payorFields } from "@/components/entities/fieldSpecs";
import { Section } from "@/components/common/Section";
import { isUuid } from "@/lib/domain/ids";

export const metadata = { title: "Payor · Budgety" };

// S-17 (detail and edit)
export default async function PayorPage({ params }: { params: Promise<{ id: string }> }): Promise<ReactNode> {
  const { user } = await requireAppUser();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const row = await getPayor(getDb(), user.id, id);
  if (!row) notFound();

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <EntityPageHeader
        backHref="/payors"
        backLabel="Payors"
        title={row.name}
        icon={<BrandIcon name={row.name} domain={row.domain} size="lg" />}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            {PAYOR_CATEGORY_LABELS[row.category]} · {row.currency}
            {row.archivedAt ? <ArchivedBadge /> : null}
          </span>
        }
      />
      <Section id="payor-details" title="Details">
        <EntityForm
          action={savePayorAction}
          fields={payorFields()}
          id={row.id}
          defaults={{
            name: row.name,
            category: row.category,
            currency: row.currency,
            country: row.country ?? "",
            domain: row.domain ?? "",
          }}
          submitLabel="Save changes"
          cancelHref="/payors"
        />
      </Section>
      <Section id="payor-manage" title="Archive or delete">
        <EntityDangerZone
          id={row.id}
          noun="payor"
          archived={row.archivedAt !== null}
          archiveAction={setPayorArchivedAction}
          deleteAction={deletePayorRowAction}
        />
      </Section>
    </div>
  );
}
