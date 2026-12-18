import type { ReactNode } from "react";
import { requireAppUser } from "@/lib/auth/session";
import { requestLocale } from "@/lib/i18n/locale";
import { getDb } from "@/lib/data/db";
import { todayIn } from "@/lib/domain/dates";
import type { AdviceView } from "@/lib/domain/agentViews";
import { loadAnalystPage } from "@/lib/agents/analystPage";
import { AgentPageHeader, generatedLabel } from "@/components/agents/AgentPageHeader";
import { AgentEmpty, AiPausedNotice, NoBudget } from "@/components/agents/AgentStatus";
import { AdvisorTabs } from "@/components/agents/AdvisorTabs";
import { AdvisorView } from "@/components/agents/AdvisorView";

export const metadata = { title: "Advisor · Budgety" };

// S-24 (F-25): Advice (AC-25.1) and Refresh (AC-25.2). The Offers tab fills in P9 with F-26.
export default async function AdvisorPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}): Promise<ReactNode> {
  const { user, profile } = await requireAppUser();
  const today = todayIn(profile.timezone);
  const [locale, params, page] = await Promise.all([
    requestLocale(),
    searchParams,
    loadAnalystPage<AdviceView>(getDb(), user.id, "advisor", today),
  ]);
  const tab = params.tab === "offers" ? "offers" : "advice";
  const { result, refresh, budget } = page;
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      <AgentPageHeader
        kind="advisor"
        title="Advisor"
        description="Concrete steps that move you toward your savings goal, ranked by how much they help."
        generated={
          tab === "advice" && result
            ? generatedLabel(result.generatedAt, result.trigger, locale, profile.timezone)
            : null
        }
        refresh={budget && tab === "advice" ? refresh : null}
      />
      <AdvisorTabs current={tab} />
      {refresh.ai !== "ok" ? <AiPausedNotice stopped={refresh.ai === "stopped"} /> : null}
      {tab === "offers" ? (
        <AgentEmpty
          title="Offers are on the way"
          description="Promotions and opportunities from your favorite providers will appear here in a later update."
        />
      ) : !budget ? (
        <NoBudget />
      ) : result ? (
        <AdvisorView advice={result} locale={locale} />
      ) : (
        <AgentEmpty
          title="No advice yet"
          description="Press Refresh to get advice now, or wait for your weekly update."
        />
      )}
    </div>
  );
}
