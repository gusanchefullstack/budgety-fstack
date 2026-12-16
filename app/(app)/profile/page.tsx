import type { ReactNode } from "react";
import { FormMessage } from "@/components/auth/FormMessage";
import { Section } from "@/components/common/Section";
import { AboutMe } from "@/components/profile/AboutMe";
import { AvatarUpload } from "@/components/profile/AvatarUpload";
import { ChangePasswordForm } from "@/components/profile/ChangePasswordForm";
import { ContactForm } from "@/components/profile/ContactForm";
import { requireAppUser } from "@/lib/auth/session";
import { getInsight } from "@/lib/data/assistant";
import { getDb } from "@/lib/data/db";
import { hasPasswordAccount } from "@/lib/data/profile";
import { avatarSrc } from "@/lib/domain/avatar";
import { isFakeMode } from "@/lib/integrations/mode";
import { allTimezones } from "@/lib/timezones";

export const metadata = { title: "Edit profile · Budgety" };

type ProfilePageProps = { searchParams: Promise<{ saved?: string }> };

// S-25 (AC-06.3, AC-08.1).
export default async function ProfilePage({ searchParams }: ProfilePageProps): Promise<ReactNode> {
  const { user, profile } = await requireAppUser();
  const db = getDb();
  const [insight, hasPassword, { saved }] = await Promise.all([
    getInsight(db, user.id),
    hasPasswordAccount(db, user.id),
    searchParams,
  ]);
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <h1 className="text-2xl font-semibold">Edit profile</h1>
      <FormMessage message={saved === "insight" ? "About me updated" : undefined} tone="success" />
      <Section id="photo-title" title="Photo">
        <AvatarUpload
          src={avatarSrc(profile.avatarUrl, profile.updatedAt.toISOString())}
          initial={(profile.firstName ?? user.email).charAt(0).toUpperCase()}
        />
      </Section>
      <Section id="contact-title" title="Contact info">
        <ContactForm
          flow="profile"
          defaults={{
            email: user.email,
            firstName: profile.firstName ?? "",
            lastName: profile.lastName ?? "",
            phoneCc: profile.phoneCc ?? "",
            phone: profile.phone ?? "",
            homeAddress: profile.homeAddress,
            jobAddress: profile.jobAddress,
            timezone: profile.timezone ?? "",
          }}
          timezones={allTimezones()}
          mapsKey={process.env.NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY ?? null}
          fakeMap={isFakeMode()}
        />
      </Section>
      <Section id="about-title" title="About me" description="What the assistant learned about you.">
        <AboutMe insight={insight} />
      </Section>
      {hasPassword ? (
        <Section id="password-title" title="Password">
          <ChangePasswordForm />
        </Section>
      ) : null}
    </div>
  );
}
