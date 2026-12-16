// AG-08 conversation flow (AC-06.1). Code owns the topic order and the turn limit; the model only
// decides whether one follow-up question is worth asking and later extracts the insight.

export const assistantTopics = ["family", "hobbies", "routines"] as const;
export type AssistantTopic = (typeof assistantTopics)[number];

export type ChatMessage = { role: "assistant" | "user"; text: string; topic: AssistantTopic };

export const OPENING_QUESTIONS: Record<AssistantTopic, string> = {
  family:
    "Let's start with your household. Who lives with you or depends on you? For example a partner, kids, parents or pets.",
  hobbies:
    "What do you enjoy doing in your free time? Hobbies, sports, clubs or anything you spend money on for fun.",
  routines:
    "Last one: what does a typical weekday look like for you, and how about weekends? Think commute, meals out and errands.",
};

export const GREETING =
  "Hi! I'm Budgety's assistant. Three quick questions help me tailor your budget and suggestions.";

// At most one follow-up per topic, so a session never exceeds 6 user turns (limit 12, architecture § 5.2).
export const MAX_ANSWERS_PER_TOPIC = 2;
export const MAX_USER_TURNS = 12;
export const MAX_MESSAGE_LENGTH = 1000;

export const ASSISTANT_UNAVAILABLE =
  "The assistant is unavailable, you can skip and try later from your profile";

export type ChatState = { topicIndex: number; answersInTopic: number; messages: ChatMessage[] };

export function startChat(): ChatState {
  return {
    topicIndex: 0,
    answersInTopic: 0,
    messages: [
      { role: "assistant", text: GREETING, topic: "family" },
      { role: "assistant", text: OPENING_QUESTIONS.family, topic: "family" },
    ],
  };
}

export function currentTopic(state: ChatState): AssistantTopic | null {
  return assistantTopics[state.topicIndex] ?? null;
}

export function isChatComplete(state: ChatState): boolean {
  return currentTopic(state) === null;
}

export function userTurnCount(state: ChatState): number {
  return state.messages.filter((message) => message.role === "user").length;
}

// The model may ask a follow-up only after the first answer of a topic.
export function canAskFollowUp(state: ChatState): boolean {
  return state.answersInTopic === 1 && userTurnCount(state) < MAX_USER_TURNS;
}

export function addUserAnswer(state: ChatState, text: string): ChatState {
  const topic = currentTopic(state);
  if (!topic) throw new Error("[assistant] the conversation is already complete");
  return {
    ...state,
    answersInTopic: state.answersInTopic + 1,
    messages: [...state.messages, { role: "user", text: text.trim(), topic }],
  };
}

export function addFollowUp(state: ChatState, question: string): ChatState {
  const topic = currentTopic(state);
  if (!topic) throw new Error("[assistant] no topic to follow up on");
  return { ...state, messages: [...state.messages, { role: "assistant", text: question.trim(), topic }] };
}

// Moves to the next topic and asks its opening question; after the last topic the chat is complete.
export function advanceTopic(state: ChatState): ChatState {
  const nextIndex = state.topicIndex + 1;
  const next = assistantTopics[nextIndex];
  const messages = next
    ? [...state.messages, { role: "assistant" as const, text: OPENING_QUESTIONS[next], topic: next }]
    : state.messages;
  return { topicIndex: nextIndex, answersInTopic: 0, messages };
}

export function mustAdvance(state: ChatState): boolean {
  return state.answersInTopic >= MAX_ANSWERS_PER_TOPIC || userTurnCount(state) >= MAX_USER_TURNS;
}

// Each line names its speaker and topic, so extraction (and the test fake) can tell the topics apart.
export function transcriptOf(state: ChatState): string {
  return state.messages
    .map((message) => `${message.role === "user" ? "User" : "Assistant"}[${message.topic}]: ${message.text}`)
    .join("\n");
}

export function answersFor(state: ChatState, topic: AssistantTopic): string[] {
  return state.messages
    .filter((message) => message.role === "user" && message.topic === topic)
    .map((m) => m.text);
}

// The editable summary (AC-06.2) shows one item per line.
export function linesToList(value: string): string[] {
  return value
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .slice(0, 30);
}
