import posthog from "posthog-js";

const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;
const host = process.env.NEXT_PUBLIC_POSTHOG_HOST;

// Privacy (AC-27.2): no autocapture, no recordings and masked text, so screen content never reaches PostHog.
if (key && host) {
  posthog.init(key, {
    api_host: host,
    defaults: "2026-08-30",
    autocapture: false,
    disable_session_recording: true,
    mask_all_text: true,
    mask_all_element_attributes: true,
    capture_exceptions: true,
    person_profiles: "identified_only",
  });
  posthog.register({ env: process.env.NEXT_PUBLIC_VERCEL_ENV ?? process.env.NODE_ENV });
}
