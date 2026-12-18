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
import { NoFavorites, OffersView } from "@/components/agents/OffersView";
import { sampleOffers } from "@/lib/sample/integrations";

export const metadata = { title: "Advisor · Budgety" };

// S-24 (F-25): Advice (AC-25.1) and Refresh (AC-25.2). Offers tab (F-26): sample data until AG-06 is wired.
export default async function AdvisorPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; sample?: string }>;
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
  const sample = params.sample;
  const ai = sample === "paused" ? "paused" : refresh.ai;
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      <AgentPageHeader
        kind="advisor"
        title="Advisor"
        description="Concrete steps that move you toward your savings goal, ranked by how much they help."
        generated={
          tab === "advice" && result
            ? generatedLabel(result.generatedAt, result.trigger, locale, profile.timezone)
            : tab === "offers" && sample !== "empty"
              ? "Updated weekly · last checked Dec 14"
              : null
        }
        refresh={budget && tab === "advice" ? refresh : null}
      />
      <AdvisorTabs current={tab} />
      {ai !== "ok" ? (
        <AiPausedNotice
          stopped={ai === "stopped"}
          detail={
            tab === "offers"
              ? "The Offer Scout is paused to keep this month's AI budget for things you ask for. The offers below stay."
              : undefined
          }
        />
      ) : null}
      {tab === "offers" ? (
        sample === "empty" ? (
          <NoFavorites />
        ) : (
          <OffersView offers={sampleOffers} locale={locale} />
        )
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
