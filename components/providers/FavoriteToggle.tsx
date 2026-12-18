"use client";

import { useOptimistic, useTransition, type ReactNode } from "react";
import { StarIcon } from "lucide-react";
import { toggleProviderFavoriteAction } from "@/actions/providerRows";
import { cn } from "@/lib/utils";

// AC-11.5: ★ on a provider row toggles `favorite` right away; the server confirms it.
export function FavoriteToggle({
  id,
  name,
  favorite,
}: {
  id: string;
  name: string;
  favorite: boolean;
}): ReactNode {
  const [optimistic, setOptimistic] = useOptimistic(favorite);
  const [, startTransition] = useTransition();
  return (
    <button
      type="button"
      aria-pressed={optimistic}
      aria-label={optimistic ? `Remove ${name} from favorites` : `Add ${name} to favorites`}
      className="flex size-9 shrink-0 items-center justify-center rounded-lg outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50"
      onClick={() =>
        startTransition(async () => {
          setOptimistic(!optimistic);
          await toggleProviderFavoriteAction(id);
        })
      }
    >
      <StarIcon
        aria-hidden
        className={cn("size-5", optimistic ? "fill-warning text-warning" : "text-muted-foreground")}
      />
    </button>
  );
}
