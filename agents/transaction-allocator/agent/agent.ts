import { defineAgent } from "eve";
import { anthropic } from "eve/models/anthropic";

// AG-02 Transaction Allocator (architecture § 5.2): Haiku 5.5, no tools. The app ranks the candidate items;
// the agent picks one by id (or none) and gives a one-line reason. Nothing is allocated until the user
// approves (AC-18.4).
export default defineAgent({
  model: anthropic("claude-haiku-5-5"),
  defaultTools: false,
});
