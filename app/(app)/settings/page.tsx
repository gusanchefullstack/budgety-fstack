import type { ReactNode } from "react";
import { Section } from "@/components/common/Section";
import { DeleteAccountDialog } from "@/components/settings/DeleteAccountDialog";
import { SettingsForm } from "@/components/settings/SettingsForm";
import { requireAppUser } from "@/lib/auth/session";

export const metadata = { title: "Settings · Budgety" };

// S-26 (AC-08.2 – AC-08.5).
export default async function SettingsPage(): Promise<ReactNode> {
  const { profile } = await requireAppUser();
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <h1 className="text-2xl font-semibold">Settings</h1>
      <Section id="preferences-title" title="Preferences">
        <SettingsForm
          alertsInApp={profile.alertsInApp}
          digestEmail={profile.digestEmail}
          theme={profile.theme}
        />
      </Section>
      <Section
        id="danger-title"
        title="Delete account"
        description="Deletes your account and all of its data, including files. You'll get a confirmation email."
      >
        <DeleteAccountDialog />
      </Section>
    </div>
  );
}
