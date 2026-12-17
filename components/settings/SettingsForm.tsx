"use client";

import { useTheme } from "next-themes";
import { useState, useTransition, type ReactNode } from "react";
import { saveSettingAction } from "@/actions/settings";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";

type Theme = "system" | "light" | "dark";
type SettingsFormProps = { alertsInApp: boolean; digestEmail: boolean; theme: Theme };

const THEMES: { value: Theme; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

// AC-08.2: every change saves immediately; the status line announces the result.
export function SettingsForm({ alertsInApp, digestEmail, theme }: SettingsFormProps): ReactNode {
  const { setTheme } = useTheme();
  const [values, setValues] = useState({ alertsInApp, digestEmail, theme });
  const [status, setStatus] = useState("");
  const [, startTransition] = useTransition();

  function save(patch: Partial<typeof values>): void {
    setValues((current) => ({ ...current, ...patch }));
    setStatus("Saving…");
    startTransition(async () => {
      const { ok } = await saveSettingAction(patch);
      setStatus(ok ? "Saved" : "Couldn't save. Try again.");
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <Label htmlFor="alertsInApp">In-app alerts</Label>
          <p className="text-sm text-muted-foreground">Budget warnings and offers inside Budgety.</p>
        </div>
        <Switch
          id="alertsInApp"
          checked={values.alertsInApp}
          onCheckedChange={(checked) => save({ alertsInApp: checked })}
        />
      </div>
      <div className="flex items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <Label htmlFor="digestEmail">Weekly email digest</Label>
          <p className="text-sm text-muted-foreground">A summary of your week, every week.</p>
        </div>
        <Switch
          id="digestEmail"
          checked={values.digestEmail}
          onCheckedChange={(checked) => save({ digestEmail: checked })}
        />
      </div>
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 text-sm font-medium">Theme</legend>
        <RadioGroup
          value={values.theme}
          onValueChange={(value) => {
            const next = value as Theme;
            setTheme(next);
            save({ theme: next });
          }}
          className="flex gap-6"
        >
          {THEMES.map((option) => (
            <div key={option.value} className="flex items-center gap-2">
              <RadioGroupItem id={`theme-${option.value}`} value={option.value} />
              <Label htmlFor={`theme-${option.value}`}>{option.label}</Label>
            </div>
          ))}
        </RadioGroup>
      </fieldset>
      <p
        role="status"
        aria-live="polite"
        data-testid="settings-status"
        className="text-sm text-muted-foreground"
      >
        {status}
      </p>
    </div>
  );
}
