import { describe, expect, it } from "vitest";
import {
  MAX_ANSWERS_PER_TOPIC,
  OPENING_QUESTIONS,
  addFollowUp,
  addUserAnswer,
  advanceTopic,
  answersFor,
  canAskFollowUp,
  currentTopic,
  isChatComplete,
  linesToList,
  mustAdvance,
  startChat,
  transcriptOf,
  userTurnCount,
} from "@/lib/domain/assistant";

// Plays a conversation the way the server action does: one optional follow-up per topic.
function play(answers: string[], followUps: (string | null)[]): ReturnType<typeof startChat> {
  let state = startChat();
  let followUpIndex = 0;
  for (const answer of answers) {
    state = addUserAnswer(state, answer);
    if (canAskFollowUp(state)) {
      const question = followUps[followUpIndex++] ?? null;
      state = question ? addFollowUp(state, question) : advanceTopic(state);
    } else {
      state = advanceTopic(state);
    }
  }
  return state;
}

describe("AG-08 conversation flow (F-06)", () => {
  it("AC-06.1 asks about family, hobbies and routines, in that order", () => {
    const state = play(
      ["Partner and two kids", "Cycling", "Train on weekdays, hiking on weekends"],
      [null, null, null],
    );
    const questions = state.messages
      .filter((message) => message.role === "assistant")
      .map((message) => message.text);
    expect(questions.slice(1)).toEqual([
      OPENING_QUESTIONS.family,
      OPENING_QUESTIONS.hobbies,
      OPENING_QUESTIONS.routines,
    ]);
    expect(isChatComplete(state)).toBe(true);
  });

  it("AC-06.1 allows one follow-up per topic, then moves on even if the model asks again", () => {
    let state = addUserAnswer(startChat(), "Two kids");
    expect(canAskFollowUp(state)).toBe(true);
    state = addFollowUp(state, "How old are they?");
    state = addUserAnswer(state, "6 and 9");
    expect(canAskFollowUp(state)).toBe(false);
    expect(mustAdvance(state)).toBe(true);
    expect(state.answersInTopic).toBe(MAX_ANSWERS_PER_TOPIC);
    state = advanceTopic(state);
    expect(currentTopic(state)).toBe("hobbies");
  });

  it("AC-06.1 keeps every session within 12 user turns (architecture § 7.2)", () => {
    const state = play(["a", "b", "c", "d", "e", "f"], ["q1", "q2", "q3"]);
    expect(isChatComplete(state)).toBe(true);
    expect(userTurnCount(state)).toBeLessThanOrEqual(12);
  });

  it("tags each answer with its topic, so extraction can tell them apart", () => {
    const state = play(["Partner", "Photography", "Gym on weekdays"], [null, null, null]);
    expect(answersFor(state, "hobbies")).toEqual(["Photography"]);
    expect(transcriptOf(state)).toContain("User[routines]: Gym on weekdays");
  });

  it("refuses answers after the conversation is complete", () => {
    const state = play(["a", "b", "c"], [null, null, null]);
    expect(() => addUserAnswer(state, "more")).toThrow();
  });

  it("AC-06.2 turns the edited summary back into one item per line", () => {
    expect(linesToList(" Partner (Ana) \n\n Two kids \n")).toEqual(["Partner (Ana)", "Two kids"]);
  });
});
