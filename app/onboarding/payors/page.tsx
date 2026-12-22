import type { ReactNode } from "react";
import { savePayorAction } from "@/actions/payors";
import { EntityForm } from "@/components/entities/EntityForm";
import { payorFields } from "@/components/entities/fieldSpecs";
import { SetupAdd } from "@/components/onboarding/SetupAdd";
import { SetupList } from "@/components/onboarding/SetupList";
import { SetupStep } from "@/components/onboarding/SetupStep";
import { requireOnboardingPage } from "@/lib/auth/session";
import { getDb } from "@/lib/data/db";
import { listSelectablePayors } from "@/lib/data/payors";
import { PAYOR_CATEGORY_LABELS } from "@/lib/domain/entities";

export const metadata = { title: "Payors · Setup · Budgety" };

// D-147 / AC-05.8: setup step 4, who pays the user.
export default async function SetupPayorsPage(): Promise<ReactNode> {
  const { user } = await requireOnboardingPage("payors");
  const payors = await listSelectablePayors(getDb(), user.id);
  return (
    <SetupStep
      step="payors"
      title="Who pays you"
      description="Employers, clients, rent you collect: where your income comes from."
    >
      <SetupList
        label="Payors"
        empty="No payors yet. Add your employer or main source of income."
        rows={payors.map((p) => ({
          id: p.id,
          name: p.name,
          domain: p.domain,
          detail: PAYOR_CATEGORY_LABELS[p.category],
        }))}
      />
      <SetupAdd label="Add a payor" open={payors.length === 0}>
        <EntityForm
          action={savePayorAction}
          fields={payorFields()}
          defaults={{}}
          submitLabel="Add payor"
          cancelHref="/onboarding/payors"
          returnTo="/onboarding/payors"
        />
      </SetupAdd>
    </SetupStep>
  );
}
