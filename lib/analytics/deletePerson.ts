import "server-only";
import { after } from "next/server";
import { isFakeMode } from "@/lib/integrations/mode";

// PostHog's private API lives on the app host (us.posthog.com), not the ingestion host (us.i.posthog.com).
export function posthogApiHost(ingestionHost: string): string {
  return ingestionHost.replace("://us.i.", "://us.").replace("://eu.i.", "://eu.").replace(/\/$/, "");
}

// AC-08.4 (D-082): remove the user's PostHog person, events and recordings after the response.
// Needs a server-only personal API key with person:write; without it the step is skipped and logged.
export function deleteAnalyticsPerson(distinctId: string): void {
  const key = process.env.POSTHOG_PERSONAL_API_KEY;
  const projectId = process.env.POSTHOG_PROJECT_ID;
  const host = process.env.NEXT_PUBLIC_POSTHOG_HOST;
  if (isFakeMode()) return;
  if (!key || !projectId || !host) {
    console.warn("[analytics/deleteAnalyticsPerson] skipped: PostHog personal API key or project ID not set");
    return;
  }

  after(async () => {
    try {
      const response = await fetch(`${posthogApiHost(host)}/api/projects/${projectId}/persons/bulk_delete/`, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ distinct_ids: [distinctId], delete_events: true, delete_recordings: true }),
      });
      if (!response.ok) console.error("[analytics/deleteAnalyticsPerson] status", response.status);
    } catch (error) {
      console.error(
        "[analytics/deleteAnalyticsPerson]",
        error instanceof Error ? error.message : "unknown error",
      );
    }
  });
}
