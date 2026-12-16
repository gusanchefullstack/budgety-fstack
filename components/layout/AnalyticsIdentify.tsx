"use client";

import posthog from "posthog-js";
import { useEffect, type ReactNode } from "react";

type AnalyticsIdentifyProps = { userId: string };

// Only the opaque user id is sent; email and name stay out of PostHog (AC-27.2).
export function AnalyticsIdentify({ userId }: AnalyticsIdentifyProps): ReactNode {
  useEffect(() => {
    if (posthog.__loaded) posthog.identify(userId);
  }, [userId]);
  return null;
}
