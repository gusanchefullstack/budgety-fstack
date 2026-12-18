import type { NextConfig } from "next";
import { withEve } from "eve/next";

const nextConfig: NextConfig = {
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
