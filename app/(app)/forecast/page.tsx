import type { ReactNode } from "react";
import { requireAppUser } from "@/lib/auth/session";
import { requestLocale } from "@/lib/i18n/locale";
import { sampleForecast, sampleRefresh, sampleState } from "@/lib/sample/agents";
import { AgentPageHeader, generatedLabel } from "@/components/agents/AgentPageHeader";
import { AgentEmpty, AgentFailedNotice, AiPausedNotice } from "@/components/agents/AgentStatus";
import { ForecastView } from "@/components/agents/ForecastView";

export const metadata = { title: "Forecast · Budgety" };

// S-23 (F-24). Sample data for the D-037 check; ?sample=empty|paused|stopped|limit|failed previews the states.
export default async function ForecastPage({
  searchParams,
}: {
  searchParams: Promise<{ sample?: string }>;
}): Promise<ReactNode> {
  const { profile } = await requireAppUser();
  const [locale, { sample }] = await Promise.all([requestLocale(), searchParams]);
  const state = sampleState(sample);
  const refresh = sampleRefresh(state);
  const result = state === "empty" ? null : sampleForecast;
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <AgentPageHeader
        title="Forecast"
        description="Where your budget is heading by its end date, if things keep going as they are."
        generated={
          result ? generatedLabel(result.generatedAt, result.trigger, locale, profile.timezone) : null
        }
        refresh={refresh}
      />
      {refresh.ai !== "ok" ? <AiPausedNotice stopped={refresh.ai === "stopped"} /> : null}
      {state === "failed" ? <AgentFailedNotice /> : null}
      {result ? (
        <ForecastView forecast={result} locale={locale} />
      ) : (
        <AgentEmpty
          title="No forecast yet"
          description="Press Refresh to project your budget now, or wait for your weekly update."
        />
      )}
    </div>
  );
}
