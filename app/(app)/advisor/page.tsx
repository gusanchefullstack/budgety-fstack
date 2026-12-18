import type { ReactNode } from "react";
import { requireAppUser } from "@/lib/auth/session";
import { requestLocale } from "@/lib/i18n/locale";
import { sampleAdvice, sampleRefresh, sampleState } from "@/lib/sample/agents";
import { AgentPageHeader, generatedLabel } from "@/components/agents/AgentPageHeader";
import { AgentEmpty, AgentFailedNotice, AiPausedNotice } from "@/components/agents/AgentStatus";
import { AdvisorTabs } from "@/components/agents/AdvisorTabs";
import { AdvisorView } from "@/components/agents/AdvisorView";

export const metadata = { title: "Advisor · Budgety" };

// S-24 (F-25; the Offers tab fills in P9 with F-26). Sample data for the D-037 check;
// ?sample=empty|paused|stopped|limit|failed previews the states.
export default async function AdvisorPage({
  searchParams,
}: {
  searchParams: Promise<{ sample?: string; tab?: string }>;
}): Promise<ReactNode> {
  const { profile } = await requireAppUser();
  const [locale, params] = await Promise.all([requestLocale(), searchParams]);
  const tab = params.tab === "offers" ? "offers" : "advice";
  const state = sampleState(params.sample);
  const refresh = sampleRefresh(state);
  const result = state === "empty" ? null : sampleAdvice;
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      <AgentPageHeader
        title="Advisor"
        description="Concrete steps that move you toward your savings goal, ranked by how much they help."
        generated={
          tab === "advice" && result
            ? generatedLabel(result.generatedAt, result.trigger, locale, profile.timezone)
            : null
        }
        refresh={refresh}
      />
      <AdvisorTabs current={tab} />
      {refresh.ai !== "ok" ? <AiPausedNotice stopped={refresh.ai === "stopped"} /> : null}
      {tab === "offers" ? (
        <AgentEmpty
          title="Offers are on the way"
          description="Promotions and opportunities from your favorite providers will appear here in a later update."
        />
      ) : (
        <>
          {state === "failed" ? <AgentFailedNotice /> : null}
          {result ? (
            <AdvisorView advice={result} locale={locale} />
          ) : (
            <AgentEmpty
              title="No advice yet"
              description="Press Refresh to get advice now, or wait for your weekly update."
            />
          )}
        </>
      )}
    </div>
  );
}
