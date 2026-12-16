import { jsonb, pgTable, smallint, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { authUser } from "@/db/schema/neonAuth";
import type { ChatMessage } from "@/lib/domain/assistant";
import type { Routines } from "@/db/schema/profileInsight";

export type PendingInsight = { family: string[]; hobbies: string[]; routines: Routines };

// The in-progress AG-08 conversation, so a reload resumes it and the eve session stays bound to its owner.
export const assistantChat = pgTable("assistant_chat", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => authUser.id, { onDelete: "cascade" }),
  eveSessionId: text("eve_session_id"),
  topicIndex: smallint("topic_index").notNull().default(0),
  answersInTopic: smallint("answers_in_topic").notNull().default(0),
  messages: jsonb("messages").$type<ChatMessage[]>().notNull(),
  // The extracted summary waiting for the user's confirmation (AC-06.2); nothing is saved to the profile before that.
  pendingInsight: jsonb("pending_insight").$type<PendingInsight>(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export type AssistantChat = typeof assistantChat.$inferSelect;
