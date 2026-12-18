import type { ReactNode } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ProgressBar } from "@/components/dashboard/ProgressBar";

type StatCardProps = {
  title: string;
  actual: string;
  planned: string;
  value: number;
  max: number;
  overPlan: boolean;
  plannedLabel?: string;
};

export function StatCard({
  title,
  actual,
  planned,
  value,
  max,
  overPlan,
  plannedLabel = "Plan to date",
}: StatCardProps): ReactNode {
  return (
    <Card>
      <CardHeader>
        <CardDescription>{title}</CardDescription>
        <CardTitle className="text-2xl">{actual}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        <ProgressBar
          value={value}
          max={max}
          label={`${title} against plan`}
          tone={overPlan ? "warning" : "primary"}
        />
        <p className="text-xs text-muted-foreground">
          {plannedLabel}: {planned}
        </p>
      </CardContent>
    </Card>
  );
}
