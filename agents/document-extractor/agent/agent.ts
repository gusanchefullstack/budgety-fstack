import { defineAgent } from "eve";
import { anthropic } from "eve/models/anthropic";

// AG-07 Document Extractor (architecture § 7.2): Haiku 5.5, no tools. P5 reads receipts (F-17); P6 adds
// statements. It only returns fields: the user reviews them and nothing is saved until they press Save
// (AC-17.3).
export default defineAgent({
  model: anthropic("claude-haiku-5-5"),
  defaultTools: false,
});
