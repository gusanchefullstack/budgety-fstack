import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { requireAppUser } from "@/lib/auth/session";
import { getDb } from "@/lib/data/db";
import { getAccount } from "@/lib/data/accounts";
import { requestLocale } from "@/lib/i18n/locale";
import { ACCOUNT_TYPE_LABELS, formatMoney, trimDecimal } from "@/lib/domain/entities";
import { deleteAccountRowAction, saveAccountAction, setAccountArchivedAction } from "@/actions/accounts";
import { EntityForm } from "@/components/entities/EntityForm";
import { EntityDangerZone } from "@/components/entities/EntityDangerZone";
import { EntityPageHeader } from "@/components/entities/EntityPageHeader";
import { BrandIcon } from "@/components/entities/BrandIcon";
import { ArchivedBadge } from "@/components/entities/ArchivedBadge";
import { accountFields } from "@/components/entities/fieldSpecs";
import { Section } from "@/components/common/Section";
import { isUuid } from "@/lib/domain/ids";

export const metadata = { title: "Account · Budgety" };

// S-15 (detail and edit). Another user's id (or a bad one) is simply not found.
export default async function AccountPage({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<ReactNode> {
  const { user } = await requireAppUser();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [row, locale] = await Promise.all([getAccount(getDb(), user.id, id), requestLocale()]);
  if (!row) notFound();

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <EntityPageHeader
        backHref="/accounts"
        backLabel="Accounts"
        title={row.name}
        icon={
          <BrandIcon
            name={row.institution}
            brand={row.type === "cash" ? null : row.institution}
            domain={row.domain}
            size="lg"
          />
        }
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            {row.institution} · {ACCOUNT_TYPE_LABELS[row.type]} ·{" "}
            <span className="font-medium text-foreground tabular-nums">
              {formatMoney(row.balance, row.currency, locale)}
            </span>
            {row.archivedAt ? <ArchivedBadge /> : null}
          </span>
        }
      />
      <Section id="account-details" title="Details">
        <EntityForm
          action={saveAccountAction}
          fields={accountFields()}
          id={row.id}
          defaults={{
            name: row.name,
            institution: row.institution,
            type: row.type,
            currency: row.currency,
            balance: trimDecimal(row.balance),
            country: row.country ?? "",
            domain: row.domain ?? "",
          }}
          submitLabel="Save changes"
          cancelHref="/accounts"
        />
      </Section>
      <Section id="account-transactions" title="Transactions">
        <p className="text-sm text-muted-foreground">
          This account&apos;s transactions will show here once you start recording them.
        </p>
      </Section>
      <Section id="account-manage" title="Archive or delete">
        <EntityDangerZone
          id={row.id}
          noun="account"
          archived={row.archivedAt !== null}
          archiveAction={setAccountArchivedAction}
          deleteAction={deleteAccountRowAction}
        />
      </Section>
    </div>
  );
}
