import "server-only";
import { after } from "next/server";
import { PostHog } from "posthog-node";
import {
  analyticsEnvironment,
  validateEventProperties,
  type EventName,
  type EventProperties,
} from "@/lib/analytics/events";

// Sends the event after the response so analytics never delays or breaks the user's action.
export function captureServerEvent<Name extends EventName>(
  distinctId: string,
  name: Name,
  properties: EventProperties<Name>,
  options: { anonymous?: boolean } = {},
): void {
  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;
  const host = process.env.NEXT_PUBLIC_POSTHOG_HOST;
  if (!key || !host) return;
  const safe = validateEventProperties(name, properties);
  if (!safe) return;

  // Outside a request (a script, a test) `after` throws; skip the event rather than fail the caller's work.
  try {
    after(send);
  } catch (error) {
    console.error(
      "[analytics/captureServerEvent] skipped:",
      error instanceof Error ? error.message : "unknown error",
    );
  }

  async function send(): Promise<void> {
    const client = new PostHog(key!, { host, flushAt: 1, flushInterval: 0 });
    try {
      // Anonymous events create no person profile, so they can't recreate a person that was just deleted.
      const personless = options.anonymous ? { $process_person_profile: false } : {};
      client.capture({
        distinctId,
        event: name,
        properties: { ...safe, ...personless, env: analyticsEnvironment() },
      });
      await client.shutdown();
    } catch (error) {
      console.error(
        "[analytics/captureServerEvent]",
        error instanceof Error ? error.message : "unknown error",
      );
    }
  }
}
