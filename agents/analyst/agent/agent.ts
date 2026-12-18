import { defineAgent } from "eve";
import { anthropic } from "eve/models/anthropic";

// AG-03 Analyzer, AG-04 Forecaster and AG-05 Advisor (architecture § 5.2): Haiku 5.5, no tools. The app
// computes every figure (D-058) and sends them as JSON; the agent writes only the words, keyed to the ids it
// was given. On-demand runs come here; the weekly runs send the same instructions through the Batch API.
export default defineAgent({
  model: anthropic("claude-haiku-5-5"),
  defaultTools: false,
});
