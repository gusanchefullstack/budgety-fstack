"use client";

import { startTransition, useActionState, useState, type ReactNode } from "react";
import { saveContactAction, type ContactState } from "@/actions/profile";
import { FormMessage } from "@/components/auth/FormMessage";
import { AddressFieldset } from "@/components/profile/AddressFieldset";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Address } from "@/db/schema/profile";
import { emptyAddress } from "@/lib/domain/address";
import { countryDialCodes } from "@/lib/domain/phone";
import { cn } from "@/lib/utils";

export type ContactDefaults = {
  email: string;
  firstName: string;
  lastName: string;
  phoneCc: string;
  phone: string;
  homeAddress: Address | null;
  jobAddress: Address | null;
  timezone: string;
};

type ContactFormProps = {
  flow: "onboarding" | "profile";
  defaults: ContactDefaults;
  timezones: string[];
  mapsKey: string | null;
  fakeMap: boolean;
};

const selectClass =
  "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive dark:bg-input/30";

function Errors({ id, errors }: { id: string; errors?: string[] }): ReactNode {
  if (!errors?.length) return null;
  return (
    <ul id={id} role="alert" className="text-sm text-destructive">
      {errors.map((error) => (
        <li key={error}>{error}</li>
      ))}
    </ul>
  );
}

// S-05 and the contact part of S-25 (F-05).
export function ContactForm({ flow, defaults, timezones, mapsKey, fakeMap }: ContactFormProps): ReactNode {
  const [state, formAction, pending] = useActionState<ContactState, FormData>(saveContactAction, {});
  const [home, setHome] = useState<Address>(defaults.homeAddress ?? emptyAddress);
  const [job, setJob] = useState<Address>(defaults.jobAddress ?? emptyAddress);
  const [timezone, setTimezone] = useState(defaults.timezone);
  const [timezoneChosen, setTimezoneChosen] = useState(defaults.timezone !== "");
  const errors = state.fieldErrors ?? {};
  const values = { ...defaults, ...state.values };
  const invalid = (key: keyof typeof errors): true | undefined => (errors[key]?.length ? true : undefined);

  return (
    <form
      noValidate
      className="flex flex-col gap-6"
      // Submitting through a transition (not the action prop) keeps React from resetting the form after a
      // rejected save, so the user's input and the map-filled fields stay put while they fix the errors.
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => formAction(data));
      }}
    >
      <input type="hidden" name="flow" value={flow} />
      <FormMessage message={state.message} tone={state.success ? "success" : "error"} />

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor="firstName">First name *</Label>
          <Input
            id="firstName"
            name="firstName"
            autoComplete="given-name"
            defaultValue={values.firstName}
            aria-invalid={invalid("firstName")}
            aria-describedby={errors.firstName ? "firstName-errors" : undefined}
          />
          <Errors id="firstName-errors" errors={errors.firstName} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="lastName">Last name *</Label>
          <Input
            id="lastName"
            name="lastName"
            autoComplete="family-name"
            defaultValue={values.lastName}
            aria-invalid={invalid("lastName")}
            aria-describedby={errors.lastName ? "lastName-errors" : undefined}
          />
          <Errors id="lastName-errors" errors={errors.lastName} />
        </div>
        <div className="flex flex-col gap-2 sm:col-span-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" value={defaults.email} readOnly aria-describedby="email-hint" />
          <p id="email-hint" className="text-xs text-muted-foreground">
            Your email is your username and can&apos;t be changed.
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:col-span-2">
          <Label htmlFor="phone">Phone</Label>
          <div className="flex gap-2">
            <select
              aria-label="Country code"
              name="phoneCc"
              defaultValue={values.phoneCc || "US"}
              className={cn(selectClass, "w-28 shrink-0")}
            >
              {countryDialCodes.map((code) => (
                <option key={code.country} value={code.country}>
                  {code.country} {code.dial}
                </option>
              ))}
            </select>
            <Input
              id="phone"
              name="phone"
              type="tel"
              autoComplete="tel-national"
              defaultValue={values.phone}
              aria-invalid={invalid("phone")}
              aria-describedby={errors.phone ? "phone-errors" : undefined}
            />
          </div>
          <Errors id="phone-errors" errors={errors.phone} />
        </div>
      </div>

      <AddressFieldset
        kind="home"
        legend="Home address"
        address={home}
        onChange={setHome}
        onTimezone={(zone) => {
          // AC-05.4: the home location suggests a timezone until the user picks one themselves.
          if (!timezoneChosen) setTimezone(zone);
        }}
        mapsKey={mapsKey}
        fakeMap={fakeMap}
      />
      <AddressFieldset
        kind="job"
        legend="Job address"
        address={job}
        onChange={setJob}
        mapsKey={mapsKey}
        fakeMap={fakeMap}
      />

      <div className="flex flex-col gap-2">
        <Label htmlFor="timezone">Timezone *</Label>
        <select
          id="timezone"
          name="timezone"
          value={timezone}
          onChange={(event) => {
            setTimezone(event.target.value);
            setTimezoneChosen(true);
          }}
          aria-invalid={invalid("timezone")}
          aria-describedby={errors.timezone ? "timezone-errors" : undefined}
          className={selectClass}
        >
          <option value="">Choose your timezone</option>
          {timezones.map((zone) => (
            <option key={zone} value={zone}>
              {zone.replaceAll("_", " ")}
            </option>
          ))}
        </select>
        <Errors id="timezone-errors" errors={errors.timezone} />
      </div>

      <Button type="submit" size="lg" className="w-full" disabled={pending} aria-busy={pending}>
        {pending ? "Saving…" : flow === "onboarding" ? "Save and continue" : "Save changes"}
      </Button>
    </form>
  );
}
