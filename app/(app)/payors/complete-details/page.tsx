import type { ReactNode } from "react";
import { requireAppUser } from "@/lib/auth/session";
import { countMissingDetails } from "@/lib/data/brandDetails";
import { getDb } from "@/lib/data/db";
import { CompleteDetails } from "@/components/entities/CompleteDetails";
import { EntityPageHeader } from "@/components/entities/EntityPageHeader";

export const metadata = { title: "Complete payor details · Budgety" };

// D-134: AG-07 suggests the missing websites, countries; the user picks what to save.
export default async function CompletePayorDetailsPage(): Promise<ReactNode> {
  const { user } = await requireAppUser();
  const missing = await countMissingDetails(getDb(), user.id, "payor");
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <EntityPageHeader backHref="/payors" backLabel="Payors" title="Complete details" />
      <CompleteDetails kind="payor" missing={missing} />
    </div>
  );
}
