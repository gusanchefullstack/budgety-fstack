import type { ReactNode } from "react";
import { requireAppUser } from "@/lib/auth/session";
import { requestLocale } from "@/lib/i18n/locale";
import { getDb } from "@/lib/data/db";
import { todayIn } from "@/lib/domain/dates";
import type { ForecastView as Forecast } from "@/lib/domain/agentViews";
import { loadAnalystPage } from "@/lib/agents/analystPage";
import { AgentPageHeader, generatedLabel } from "@/components/agents/AgentPageHeader";
import { AgentEmpty, AiPausedNotice, NoBudget } from "@/components/agents/AgentStatus";
import { ForecastView } from "@/components/agents/ForecastView";

export const metadata = { title: "Forecast · Budgety" };

// S-23 (F-24): the latest Forecast for the dashboard's budget (AC-24.1) and Refresh (AC-24.2).
export default async function ForecastPage(): Promise<ReactNode> {
  const { user, profile } = await requireAppUser();
  const today = todayIn(profile.timezone);
  const [locale, page] = await Promise.all([
    requestLocale(),
    loadAnalystPage<Forecast>(getDb(), user.id, "forecast", today),
  ]);
  const { result, refresh, budget } = page;
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <AgentPageHeader
        kind="forecast"
        title="Forecast"
        description="Where your budget is heading by its end date, if things keep going as they are."
        generated={
          result ? generatedLabel(result.generatedAt, result.trigger, locale, profile.timezone) : null
        }
        refresh={budget ? refresh : null}
      />
      {refresh.ai !== "ok" ? <AiPausedNotice stopped={refresh.ai === "stopped"} /> : null}
      {!budget ? (
        <NoBudget />
      ) : result ? (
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
