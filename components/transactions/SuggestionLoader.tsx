"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { suggestAllocationsAction } from "@/actions/suggestions";

// D-113: asks AG-02 once for the Needs-review rows on screen that have no suggestion yet, then reloads them.
export function SuggestionLoader({ ids }: { ids: string[] }): ReactNode {
  const router = useRouter();
  const asked = useRef<string>("");
  const key = ids.join(",");
  useEffect(() => {
    if (!key || asked.current === key) return;
    asked.current = key;
    suggestAllocationsAction(key.split(","))
      .catch(() => undefined)
      .finally(() => router.refresh());
  }, [key, router]);
  return null;
}
