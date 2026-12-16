"use client";

import { useActionState, useEffect, useRef, type ReactNode } from "react";
import { sendAssistantMessage, type AssistantState } from "@/actions/assistant";
import { InsightSummary } from "@/components/assistant/InsightSummary";
import { FormMessage } from "@/components/auth/FormMessage";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MAX_MESSAGE_LENGTH } from "@/lib/domain/assistant";
import { cn } from "@/lib/utils";

type AssistantChatProps = { flow: "onboarding" | "profile"; initial: AssistantState; skip?: ReactNode };

// S-06 / S-25 re-run (F-06). Text only; voice joins this screen in P9 (D-024).
export function AssistantChat({ flow, initial, skip }: AssistantChatProps): ReactNode {
  const [state, formAction, pending] = useActionState(sendAssistantMessage, initial);
  const formRef = useRef<HTMLFormElement>(null);
  const endRef = useRef<HTMLLIElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
    if (!state.error) formRef.current?.reset();
  }, [state]);

  return (
    <div className="flex flex-col gap-4">
      <ol role="log" aria-label="Conversation" aria-live="polite" className="flex flex-col gap-3">
        {state.messages.map((message, index) => (
          <li
            key={index}
            data-role={message.role}
            className={cn(
              "max-w-[85%] rounded-lg px-3 py-2 text-sm",
              message.role === "assistant"
                ? "self-start bg-muted text-foreground"
                : "self-end bg-primary text-primary-foreground",
            )}
          >
            <span className="sr-only">{message.role === "assistant" ? "Assistant: " : "You: "}</span>
            {message.text}
          </li>
        ))}
        <li ref={endRef} aria-hidden className="h-0" />
      </ol>

      <FormMessage message={state.error} tone="error" />

      {state.summary ? (
        <InsightSummary flow={flow} summary={state.summary} />
      ) : (
        <form ref={formRef} action={formAction} className="flex flex-col gap-2">
          <Label htmlFor="assistant-message">Your answer</Label>
          <Textarea
            id="assistant-message"
            name="message"
            rows={3}
            maxLength={MAX_MESSAGE_LENGTH}
            disabled={pending}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
          />
          <Button type="submit" size="lg" disabled={pending} aria-busy={pending}>
            {pending ? "Thinking…" : "Send"}
          </Button>
        </form>
      )}
      {skip}
    </div>
  );
}
