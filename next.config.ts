import type { NextConfig } from "next";
import { withEve } from "eve/next";

// Architecture § 6 / D-129: a CSP without nonces (Next.js guide), with an allowlist for the services the browser
// talks to: Google Maps (S-05/S-25 pin), PostHog, Plaid Link, ElevenLabs realtime speech-to-text (its audio
// worklet loads from a blob: URL), Logo.dev images and Vercel Blob (the browser uploads statements and
// receipts straight to https://vercel.com/api/blob/). Server-side calls (Neon Auth, Claude, Resend, …) aren't
// affected.
const isDev = process.env.NODE_ENV === "development";
// Vercel adds its toolbar (vercel.live) to preview deployments only; allow it there, never in production.
const isPreview = process.env.VERCEL_ENV === "preview";
const toolbar = (sources: string) => (isPreview ? ` ${sources}` : "");
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' blob:${isDev ? " 'unsafe-eval'" : ""} https://maps.googleapis.com https://cdn.plaid.com https://us-assets.i.posthog.com${toolbar("https://vercel.live")}`,
  `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com${toolbar("https://vercel.live")}`,
  "img-src 'self' blob: data: https:",
  `font-src 'self' data: https://fonts.gstatic.com${toolbar("https://vercel.live https://assets.vercel.com")}`,
  `connect-src 'self'${isDev ? " ws:" : ""} https://maps.googleapis.com https://*.googleapis.com https://us.i.posthog.com https://us-assets.i.posthog.com https://*.plaid.com https://api.elevenlabs.io wss://api.elevenlabs.io https://vercel.com/api/blob/${toolbar("https://vercel.live wss://ws-us3.pusher.com")}`,
  `frame-src https://cdn.plaid.com${toolbar("https://vercel.live")}`,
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
