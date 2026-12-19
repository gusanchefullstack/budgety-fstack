import type { ReactNode } from "react";
import { requireAppUser } from "@/lib/auth/session";
import { countMissingDetails } from "@/lib/data/brandDetails";
import { getDb } from "@/lib/data/db";
import { CompleteDetails } from "@/components/entities/CompleteDetails";
import { EntityPageHeader } from "@/components/entities/EntityPageHeader";

export const metadata = { title: "Complete provider details · Budgety" };

// D-134: AG-07 suggests the missing websites, countries and cities; the user picks what to save.
export default async function CompleteProviderDetailsPage(): Promise<ReactNode> {
  const { user } = await requireAppUser();
  const missing = await countMissingDetails(getDb(), user.id, "provider");
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <EntityPageHeader backHref="/providers" backLabel="Providers" title="Complete details" />
      <CompleteDetails kind="provider" missing={missing} />
    </div>
  );
}
