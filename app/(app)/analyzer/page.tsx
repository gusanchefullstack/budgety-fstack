import type { ReactNode } from "react";
import { requireAppUser } from "@/lib/auth/session";
import { requestLocale } from "@/lib/i18n/locale";
import { getDb } from "@/lib/data/db";
import { todayIn } from "@/lib/domain/dates";
import type { AnalysisView } from "@/lib/domain/agentViews";
import { loadAnalystPage } from "@/lib/agents/analystPage";
import { AgentPageHeader, generatedLabel } from "@/components/agents/AgentPageHeader";
import { AgentEmpty, AiPausedNotice, NoBudget } from "@/components/agents/AgentStatus";
import { AnalyzerView } from "@/components/agents/AnalyzerView";

export const metadata = { title: "Analyzer · Budgety" };

// S-22 (F-23): the latest Analyzer result for the dashboard's budget (AC-23.1) and Refresh (AC-23.2).
export default async function AnalyzerPage(): Promise<ReactNode> {
  const { user, profile } = await requireAppUser();
  const today = todayIn(profile.timezone);
  const [locale, page] = await Promise.all([
    requestLocale(),
    loadAnalystPage<AnalysisView>(getDb(), user.id, "analyzer", today),
  ]);
  const { result, refresh, budget } = page;
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <AgentPageHeader
        kind="analyzer"
        title="Analyzer"
        description="How your budget is going: what you've earned and spent against the plan, and what stands out."
        generated={
          result ? generatedLabel(result.generatedAt, result.trigger, locale, profile.timezone) : null
        }
        refresh={budget ? refresh : null}
      />
      {refresh.ai !== "ok" ? <AiPausedNotice stopped={refresh.ai === "stopped"} /> : null}
      {!budget ? (
        <NoBudget />
      ) : result ? (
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
