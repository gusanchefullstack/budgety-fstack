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
import { countFavorites, lastScoutRun, listOffers } from "@/lib/data/offers";
import { formatDate } from "@/lib/domain/dates";

export const metadata = { title: "Advisor · Budgety" };

// S-24: Advice (F-25, AC-25.1, AC-25.2) and Offers (F-26, AC-26.2, AC-26.4) from the weekly Offer Scout.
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
  const ai = refresh.ai;
  const db = getDb();
  const [favorites, offers, lastChecked] =
    tab === "offers"
      ? await Promise.all([countFavorites(db, user.id), listOffers(db, user.id), lastScoutRun(db, user.id)])
      : [0, [], null];
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      <AgentPageHeader
        kind="advisor"
        title="Advisor"
        description="Concrete steps that move you toward your savings goal, ranked by how much they help."
        generated={
          tab === "advice" && result
            ? generatedLabel(result.generatedAt, result.trigger, locale, profile.timezone)
            : tab === "offers" && lastChecked
              ? `Updated weekly · last checked ${formatDate(lastChecked, locale)}`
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
        favorites === 0 && offers.length === 0 ? (
          <NoFavorites />
        ) : offers.length > 0 ? (
          <OffersView offers={offers} locale={locale} />
        ) : (
          <AgentEmpty
            title="No offers yet"
            description="The Offer Scout checks your favorite providers once a week and lists what it finds here."
          />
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
