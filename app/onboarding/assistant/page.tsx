import type { ReactNode } from "react";
import { skipAssistant } from "@/actions/assistant";
import { AssistantChat } from "@/components/assistant/AssistantChat";
import { StepIndicator } from "@/components/onboarding/StepIndicator";
import { Button } from "@/components/ui/button";
import { requireOnboardingPage } from "@/lib/auth/session";
import { getChat } from "@/lib/data/assistant";
import { getDb } from "@/lib/data/db";
import { assistantVoice } from "@/lib/data/voice";
import { startChat } from "@/lib/domain/assistant";

export const metadata = { title: "About you · Budgety" };

// S-06 (AC-05.1, AC-06.1 – AC-06.2, AC-06.4, AC-06.5).
export default async function OnboardingAssistantPage(): Promise<ReactNode> {
  const { user } = await requireOnboardingPage("assistant");
  const db = getDb();
  const [chat, { voice, fakeTranscript }] = await Promise.all([getChat(db, user.id), assistantVoice(db)]);
  return (
    <>
      <StepIndicator current="assistant" />
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">A few questions about you</h1>
        <p className="text-sm text-muted-foreground">
          Your answers help Budgety tailor budgets and suggestions. You can skip and do this later from your
          profile.
        </p>
      </div>
      <AssistantChat
        flow="onboarding"
        initial={{ messages: chat?.messages ?? startChat().messages, summary: chat?.pendingInsight ?? null }}
        voice={voice}
        fakeTranscript={fakeTranscript}
        skip={
          <form action={skipAssistant}>
            <Button type="submit" variant="outline" size="lg" className="w-full">
              Skip
            </Button>
          </form>
        }
      />
    </>
  );
}
