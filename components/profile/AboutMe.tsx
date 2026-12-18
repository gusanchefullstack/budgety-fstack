import Link from "next/link";
import type { ReactNode } from "react";
import { buttonVariants } from "@/components/ui/button";
import type { ProfileInsight } from "@/db/schema";

function Items({ title, items }: { title: string; items: string[] }): ReactNode {
  return (
    <div className="flex flex-col gap-1">
      <h3 className="text-sm font-medium">{title}</h3>
      {items.length > 0 ? (
        <ul className="list-inside list-disc text-sm text-muted-foreground">
          {items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">Nothing yet</p>
      )}
    </div>
  );
}

// AC-06.3: the confirmed insights, with a way to run the assistant again (AC-08.1).
export function AboutMe({ insight }: { insight: ProfileInsight | null }): ReactNode {
  return (
    <div className="flex flex-col gap-4" data-testid="about-me">
      {insight ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Items title="Family and household" items={insight.family} />
          <Items title="Hobbies" items={insight.hobbies} />
          <Items title="Weekday routine" items={insight.routines.weekday} />
          <Items title="Weekend routine" items={insight.routines.weekend} />
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          Tell the assistant about your household, hobbies and routines to get tailored suggestions.
        </p>
      )}
      <Link
        href="/profile/assistant"
        className={buttonVariants({ variant: "outline", className: "self-start" })}
      >
        {insight ? "Run the assistant again" : "Talk to the assistant"}
      </Link>
    </div>
  );
}
