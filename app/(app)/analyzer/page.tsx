import type { ReactNode } from "react";
import { requireAppUser } from "@/lib/auth/session";
import { requestLocale } from "@/lib/i18n/locale";
import { sampleAnalysis, sampleRefresh, sampleState } from "@/lib/sample/agents";
import { AgentPageHeader, generatedLabel } from "@/components/agents/AgentPageHeader";
import { AgentEmpty, AgentFailedNotice, AiPausedNotice } from "@/components/agents/AgentStatus";
import { AnalyzerView } from "@/components/agents/AnalyzerView";

export const metadata = { title: "Analyzer · Budgety" };

// S-22 (F-23). Sample data for the D-037 check; ?sample=empty|paused|stopped|limit|failed previews the states.
export default async function AnalyzerPage({
  searchParams,
}: {
  searchParams: Promise<{ sample?: string }>;
}): Promise<ReactNode> {
  const { profile } = await requireAppUser();
  const [locale, { sample }] = await Promise.all([requestLocale(), searchParams]);
  const state = sampleState(sample);
  const refresh = sampleRefresh(state);
  const result = state === "empty" ? null : sampleAnalysis;
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <AgentPageHeader
        title="Analyzer"
        description="How your budget is going: what you've earned and spent against the plan, and what stands out."
        generated={
          result ? generatedLabel(result.generatedAt, result.trigger, locale, profile.timezone) : null
        }
        refresh={refresh}
      />
      {refresh.ai !== "ok" ? <AiPausedNotice stopped={refresh.ai === "stopped"} /> : null}
      {state === "failed" ? <AgentFailedNotice /> : null}
      {result ? (
        <AnalyzerView analysis={result} locale={locale} />
      ) : (
        <AgentEmpty
          title="No analysis yet"
          description="Press Refresh to analyze your budget now, or wait for your weekly update."
        />
      )}
    </div>
  );
}
