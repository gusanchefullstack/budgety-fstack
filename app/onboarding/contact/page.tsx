import type { ReactNode } from "react";
import { ContactForm } from "@/components/profile/ContactForm";
import { StepIndicator } from "@/components/onboarding/StepIndicator";
import { requireOnboardingPage } from "@/lib/auth/session";
import { isFakeMode } from "@/lib/integrations/mode";
import { allTimezones } from "@/lib/timezones";

export const metadata = { title: "Contact info · Budgety" };

// S-05 (AC-05.1 – AC-05.6).
export default async function OnboardingContactPage(): Promise<ReactNode> {
  const { user, profile } = await requireOnboardingPage("contact");
  // Google gives a real name; an email sign-up's name is only the email's local part, so it isn't offered.
  const fromGoogle = profile.passwordChangedAt === null;
  const [givenName = "", ...familyNames] = fromGoogle ? user.name.split(" ") : [];
  return (
    <>
      <StepIndicator current="contact" />
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Tell us about you</h1>
        <p className="text-sm text-muted-foreground">
          Your name and timezone are required. Addresses are optional and help us suggest providers near you.
        </p>
      </div>
      <ContactForm
        flow="onboarding"
        defaults={{
          email: user.email,
          firstName: profile.firstName ?? givenName,
          lastName: profile.lastName ?? familyNames.join(" "),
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
    </>
  );
}
