import { defineAgent } from "eve";
import { anthropic } from "eve/models/anthropic";

// AG-01 Budget Builder (architecture § 5.2): Haiku 5.5, no tools. It receives a code summary of the user's
// history (no raw transactions) and drafts categories, items and a goal; the app validates the draft and
// saves it as a Draft the user approves (AC-15.1, AC-15.2).
export default defineAgent({
  model: anthropic("claude-haiku-5-5"),
  defaultTools: false,
});
