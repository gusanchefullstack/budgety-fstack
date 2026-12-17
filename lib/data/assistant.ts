import "server-only";
import { eq } from "drizzle-orm";
import type { Database } from "@/lib/data/db";
import {
  assistantChat,
  profileInsight,
  type AssistantChat,
  type PendingInsight,
  type ProfileInsight,
  type Routines,
} from "@/db/schema";
import type { ChatState } from "@/lib/domain/assistant";

export async function getChat(db: Database, userId: string): Promise<AssistantChat | null> {
  const rows = await db.select().from(assistantChat).where(eq(assistantChat.userId, userId)).limit(1);
  return rows[0] ?? null;
}

export async function saveChat(
  db: Database,
  userId: string,
  state: ChatState,
  eveSessionId: string | null,
  pendingInsight: PendingInsight | null = null,
): Promise<void> {
  const values = {
    userId,
    eveSessionId,
    pendingInsight,
    topicIndex: state.topicIndex,
    answersInTopic: state.answersInTopic,
    messages: state.messages,
  };
  await db
    .insert(assistantChat)
    .values(values)
    .onConflictDoUpdate({ target: assistantChat.userId, set: values });
}

export async function deleteChat(db: Database, userId: string): Promise<void> {
  await db.delete(assistantChat).where(eq(assistantChat.userId, userId));
}

export async function getInsight(db: Database, userId: string): Promise<ProfileInsight | null> {
  const rows = await db.select().from(profileInsight).where(eq(profileInsight.userId, userId)).limit(1);
  return rows[0] ?? null;
}

type InsightInput = { family: string[]; hobbies: string[]; routines: Routines; transcript: string };

// A confirmed re-run replaces the previous insight (spec § 6.1).
export async function saveInsight(db: Database, userId: string, input: InsightInput): Promise<void> {
  const values = { userId, ...input, confirmedAt: new Date() };
  await db
    .insert(profileInsight)
    .values(values)
    .onConflictDoUpdate({ target: profileInsight.userId, set: values });
}
