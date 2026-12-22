import Link from "next/link";
import type { ReactNode } from "react";
import { saveProviderAction } from "@/actions/providerRows";
import { EntityForm } from "@/components/entities/EntityForm";
import { providerFields } from "@/components/entities/fieldSpecs";
import { SetupAdd } from "@/components/onboarding/SetupAdd";
import { SetupList } from "@/components/onboarding/SetupList";
import { SetupStep } from "@/components/onboarding/SetupStep";
import { requireOnboardingPage } from "@/lib/auth/session";
import { getDb } from "@/lib/data/db";
import { listProviders } from "@/lib/data/providers";
import { CATEGORY_LABELS } from "@/lib/domain/providers";

export const metadata = { title: "Providers · Setup · Budgety" };

// D-147 / AC-05.9: setup step 5, whom the user pays. Nearby suggestions (S-07) are one link away.
export default async function SetupProvidersPage(): Promise<ReactNode> {
  const { user } = await requireOnboardingPage("providers");
  const providers = await listProviders(getDb(), user.id);
  return (
    <SetupStep
      step="providers"
      title="Whom you pay"
      description={
        <>
          Landlord, utilities, stores, subscriptions. You can also{" "}
          <Link href="/providers/nearby" className="font-medium text-foreground underline underline-offset-2">
            pick from providers near you
          </Link>
          .
        </>
      }
    >
      <SetupList
        label="Providers"
        empty="No providers yet. Add the ones you pay every month, like your landlord or phone company."
        rows={providers.map((p) => ({
          id: p.id,
          name: p.name,
          domain: p.domain,
          favorite: p.favorite,
          detail: CATEGORY_LABELS[p.category],
        }))}
      />
      <SetupAdd label="Add a provider" open={providers.length === 0}>
        <EntityForm
          action={saveProviderAction}
          fields={providerFields()}
          defaults={{}}
          submitLabel="Add provider"
          cancelHref="/onboarding/providers"
          returnTo="/onboarding/providers"
        />
      </SetupAdd>
    </SetupStep>
  );
}
