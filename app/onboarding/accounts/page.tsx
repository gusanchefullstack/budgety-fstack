import type { ReactNode } from "react";
import { saveAccountAction } from "@/actions/accounts";
import { EntityForm } from "@/components/entities/EntityForm";
import { accountFields } from "@/components/entities/fieldSpecs";
import { SetupAdd } from "@/components/onboarding/SetupAdd";
import { SetupList } from "@/components/onboarding/SetupList";
import { SetupStep } from "@/components/onboarding/SetupStep";
import { requireOnboardingPage } from "@/lib/auth/session";
import { listSelectableAccounts } from "@/lib/data/accounts";
import { getDb } from "@/lib/data/db";
import { ACCOUNT_TYPE_LABELS, formatMoney } from "@/lib/domain/entities";
import { requestLocale } from "@/lib/i18n/locale";

export const metadata = { title: "Accounts · Setup · Budgety" };

// D-147 / AC-05.7: setup step 3, the accounts money moves through.
export default async function SetupAccountsPage(): Promise<ReactNode> {
  const { user } = await requireOnboardingPage("accounts");
  const [accounts, locale] = await Promise.all([listSelectableAccounts(getDb(), user.id), requestLocale()]);
  return (
    <SetupStep
      step="accounts"
      title="Your accounts"
      description="The bank accounts, cards and cash your money moves through. Imported ones are already here."
    >
      <SetupList
        label="Accounts"
        empty="No accounts yet. Add the one you use most, like your checking account."
        rows={accounts.map((a) => ({
          id: a.id,
          name: a.name,
          domain: a.domain,
          detail: [a.institution, ACCOUNT_TYPE_LABELS[a.type], formatMoney(a.balance, a.currency, locale)]
            .filter(Boolean)
            .join(" · "),
        }))}
      />
      <SetupAdd label="Add an account" open={accounts.length === 0}>
        <EntityForm
          action={saveAccountAction}
          fields={accountFields()}
          defaults={{}}
          submitLabel="Add account"
          cancelHref="/onboarding/accounts"
          returnTo="/onboarding/accounts"
        />
      </SetupAdd>
    </SetupStep>
  );
}
