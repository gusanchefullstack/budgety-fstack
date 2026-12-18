import Link from "next/link";
import type { ReactNode } from "react";
import { AssistantChat } from "@/components/assistant/AssistantChat";
import { buttonVariants } from "@/components/ui/button";
import { requireAppUser } from "@/lib/auth/session";
import { getChat } from "@/lib/data/assistant";
import { getDb } from "@/lib/data/db";
import { startChat } from "@/lib/domain/assistant";

export const metadata = { title: "Profile assistant · Budgety" };

// S-25 re-run of AG-08 (AC-08.1); a confirmed result replaces the current About me.
export default async function ProfileAssistantPage({
  searchParams,
}: {
  searchParams: Promise<{ sample?: string }>;
}): Promise<ReactNode> {
  const { user } = await requireAppUser();
  const { sample } = await searchParams;
  const chat = await getChat(getDb(), user.id);
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Profile assistant</h1>
        <p className="text-sm text-muted-foreground">Your confirmed answers replace your current About me.</p>
      </div>
      <AssistantChat
        flow="profile"
        initial={{ messages: chat?.messages ?? startChat().messages, summary: chat?.pendingInsight ?? null }}
        voice={
          sample === "voice-used-up"
            ? { available: false, minutesLeft: 0 }
            : { available: true, minutesLeft: 12 }
        }
        skip={
          <Link href="/profile" className={buttonVariants({ variant: "outline", size: "lg" })}>
            Back to profile
          </Link>
        }
      />
    </div>
  );
}
