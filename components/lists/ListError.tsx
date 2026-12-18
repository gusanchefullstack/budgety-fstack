"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";

// Spec §5.4 error state, used by each list's error.tsx.
export function ListError({ retry }: { retry: () => void }): ReactNode {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-xl border px-6 py-10 text-center">
      <p className="font-medium">Something went wrong. Try again</p>
      <Button variant="outline" onClick={retry}>
        Retry
      </Button>
    </div>
  );
}
