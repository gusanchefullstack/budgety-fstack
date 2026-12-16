"use client";

import { useFormStatus } from "react-dom";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";

type SubmitButtonProps = { children: ReactNode; pendingLabel: string };

export function SubmitButton({ children, pendingLabel }: SubmitButtonProps): ReactNode {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" size="lg" className="w-full" disabled={pending} aria-busy={pending}>
      {pending ? pendingLabel : children}
    </Button>
  );
}
