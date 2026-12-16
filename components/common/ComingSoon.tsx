import type { ReactNode } from "react";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type ComingSoonProps = { title: string; description: string; phase: string };

export function ComingSoon({ title, description, phase }: ComingSoonProps): ReactNode {
  return (
    <section className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">{title}</h1>
      <Card>
        <CardHeader>
          <CardTitle>Coming soon</CardTitle>
          <CardDescription>
            {description} This screen arrives in {phase}.
          </CardDescription>
        </CardHeader>
      </Card>
    </section>
  );
}
