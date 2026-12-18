import type { NextConfig } from "next";
import { withEve } from "eve/next";

// Architecture § 6 / D-129: a CSP without nonces (Next.js guide), with an allowlist for the services the browser
// talks to: Google Maps (S-05/S-25 pin), PostHog, Plaid Link, ElevenLabs realtime speech-to-text (its audio
// worklet loads from a blob: URL) and Logo.dev images. Server-side calls (Neon Auth, Claude, Resend, …) aren't
// affected.
const isDev = process.env.NODE_ENV === "development";
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' blob:${isDev ? " 'unsafe-eval'" : ""} https://maps.googleapis.com https://cdn.plaid.com https://us-assets.i.posthog.com`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' blob: data: https:",
  "font-src 'self' data: https://fonts.gstatic.com",
  `connect-src 'self'${isDev ? " ws:" : ""} https://maps.googleapis.com https://*.googleapis.com https://us.i.posthog.com https://us-assets.i.posthog.com https://*.plaid.com https://api.elevenlabs.io wss://api.elevenlabs.io`,
  "frame-src https://cdn.plaid.com",
  "worker-src 'self' blob:",
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "upgrade-insecure-requests",
].join("; ");

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
  /* config options here */
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

// eve runs the agents in agents/<name>/agent as their own service next to the app, under /eve/<name>/v1/*.
export default withEve(nextConfig);
