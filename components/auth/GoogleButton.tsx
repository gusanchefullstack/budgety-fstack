"use client";

import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth/client";

type GoogleButtonProps = { label: string; returnTo: string | null };

export function GoogleButton({ label, returnTo }: GoogleButtonProps): ReactNode {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function handleClick(): Promise<void> {
    setPending(true);
    setError(null);
    const welcome = returnTo ? `/welcome?returnTo=${encodeURIComponent(returnTo)}` : "/welcome";
    const { error: signInError } = await authClient.signIn.social({
      provider: "google",
      callbackURL: `${window.location.origin}${welcome}`,
    });
    if (signInError) {
      console.error("[GoogleButton]", signInError.code ?? "unknown");
      setError("Google sign-in is unavailable right now. Try again or use email.");
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <Button
        type="button"
        variant="outline"
        size="lg"
        className="w-full"
        disabled={pending}
        onClick={handleClick}
      >
        {label}
      </Button>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
