"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth/session";
import { getDb, type Database } from "@/lib/data/db";
import { deleteChat, getChat, saveChat, saveInsight } from "@/lib/data/assistant";
import { advanceOnboarding } from "@/lib/data/profile";
import { addToAppCounter, getAppCounter, writeAgentLog } from "@/lib/data/usage";
import { AGENT_NAME, profileAssistant, type AgentUsage } from "@/lib/agents/profileAssistant";
import { captureServerEvent } from "@/lib/analytics/server";
import {
  ASSISTANT_UNAVAILABLE,
  MAX_MESSAGE_LENGTH,
  addFollowUp,
  addUserAnswer,
  advanceTopic,
  canAskFollowUp,
  currentTopic,
  isChatComplete,
  linesToList,
  startChat,
  transcriptOf,
  type ChatMessage,
  type ChatState,
} from "@/lib/domain/assistant";
import { AI_PAUSED_MESSAGE, aiSpendKey, costUsd, isOverCap, monthlyCapUsd } from "@/lib/domain/aiBudget";
import type { PendingInsight } from "@/db/schema";

export type AssistantState = {
  messages: ChatMessage[];
  summary: PendingInsight | null;
  error?: string;
};

const flowSchema = z.enum(["onboarding", "profile"]);

async function requireUserId(): Promise<string> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return user.id;
}

async function meter(
  db: Database,
  userId: string,
  runId: string,
  step: string,
  usage: AgentUsage,
): Promise<void> {
  const cost = costUsd(usage.tokensIn, usage.tokensOut);
  await addToAppCounter(db, aiSpendKey(new Date()), cost);
  await writeAgentLog(db, {
    userId,
    agent: AGENT_NAME,
    runId,
    level: "info",
    message: `${step} completed`,
    inputSummary: { step },
    tokensIn: usage.tokensIn,
    tokensOut: usage.tokensOut,
    costUsd: cost,
  });
}

export async function sendAssistantMessage(
  _prev: AssistantState,
  formData: FormData,
): Promise<AssistantState> {
  const userId = await requireUserId();
  const db = getDb();
  const chat = await getChat(db, userId);
  let state: ChatState = chat
    ? { topicIndex: chat.topicIndex, answersInTopic: chat.answersInTopic, messages: chat.messages }
    : startChat();
  let sessionId = chat?.eveSessionId ?? null;
  const unchanged: AssistantState = { messages: state.messages, summary: chat?.pendingInsight ?? null };

  const text = String(formData.get("message") ?? "").trim();
  if (text.length === 0) return { ...unchanged, error: "Type an answer first" };
  if (text.length > MAX_MESSAGE_LENGTH)
    return { ...unchanged, error: `Keep answers under ${MAX_MESSAGE_LENGTH} characters` };
  if (isChatComplete(state)) return unchanged;

  const spent = await getAppCounter(db, aiSpendKey(new Date()));
  if (isOverCap(spent, monthlyCapUsd(process.env.AI_MONTHLY_CAP_USD)))
    return { ...unchanged, error: AI_PAUSED_MESSAGE };

  const runId = sessionId ?? randomUUID();
  const assistant = profileAssistant();
  try {
    state = addUserAnswer(state, text);
    const topic = currentTopic(state);
    if (topic && canAskFollowUp(state)) {
      const result = await assistant.followUp({ sessionId, topic, answer: text });
      sessionId = result.sessionId;
      await meter(db, userId, runId, "follow-up", result.usage);
      state = result.question ? addFollowUp(state, result.question) : advanceTopic(state);
    } else {
      state = advanceTopic(state);
    }

    let summary: PendingInsight | null = null;
    if (isChatComplete(state)) {
      const result = await assistant.extract({ sessionId, transcript: transcriptOf(state) });
      sessionId = result.sessionId;
      await meter(db, userId, runId, "extract", result.usage);
      summary = result.insight;
      captureServerEvent(userId, "agent_run", { agent: "AG-08", trigger: "on_demand" });
    }
    await saveChat(db, userId, state, sessionId, summary);
    return { messages: state.messages, summary };
  } catch (error) {
    // AC-06.5 / rule 18: the details go to agent_logs; the user sees one readable message and can skip.
    await writeAgentLog(db, {
      userId,
      agent: AGENT_NAME,
      runId,
      level: "error",
      message: "assistant turn failed",
      inputSummary: { topic: currentTopic(state) ?? "done", answerLength: text.length },
      error: error instanceof Error ? error.message.slice(0, 500) : "unknown error",
    }).catch(() => undefined);
    return { ...unchanged, error: ASSISTANT_UNAVAILABLE };
  }
}

export async function confirmInsight(formData: FormData): Promise<void> {
  const userId = await requireUserId();
  const flow = flowSchema.parse(formData.get("flow"));
  const db = getDb();
  const chat = await getChat(db, userId);
  if (!chat?.pendingInsight) redirect(flow === "onboarding" ? "/onboarding/assistant" : "/profile/assistant");
  const lines = (name: string): string[] => linesToList(String(formData.get(name) ?? ""));
  await saveInsight(db, userId, {
    family: lines("family"),
    hobbies: lines("hobbies"),
    routines: { weekday: lines("weekday"), weekend: lines("weekend") },
    transcript: transcriptOf({ topicIndex: chat.topicIndex, answersInTopic: 0, messages: chat.messages }),
  });
  await deleteChat(db, userId);
  if (flow === "onboarding") {
    await advanceOnboarding(db, userId, "assistant", "providers");
    captureServerEvent(userId, "onboarding_step_completed", { step: "assistant" });
    redirect("/onboarding/providers");
  }
  redirect("/profile?saved=insight");
}

export async function restartAssistant(formData: FormData): Promise<void> {
  const userId = await requireUserId();
  const flow = flowSchema.parse(formData.get("flow"));
  await deleteChat(getDb(), userId);
  redirect(flow === "onboarding" ? "/onboarding/assistant" : "/profile/assistant");
}

export async function skipAssistant(): Promise<void> {
  const userId = await requireUserId();
  await advanceOnboarding(getDb(), userId, "assistant", "providers");
  redirect("/onboarding/providers");
}
