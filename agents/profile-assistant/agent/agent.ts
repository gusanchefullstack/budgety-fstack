import { defineAgent } from "eve";
import { anthropic } from "eve/models/anthropic";

// AG-08 Profile Assistant (architecture § 7.2): Haiku 5.5, no tools. The app's server code drives the
// conversation and saves the result only after the user confirms it (AC-06.2, D-068).
export default defineAgent({
  model: anthropic("claude-haiku-5-5"),
  defaultTools: false,
});
