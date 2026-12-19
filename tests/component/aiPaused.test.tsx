import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AiPausedNotice } from "@/components/agents/AgentStatus";

describe("AC-28.3 the paused notice", () => {
  afterEach(cleanup);

  it.each([
    [false, /Refresh still works/],
    [true, /Refresh is off too/],
  ])("shows the same message whether paused or at the cap (stopped: %s)", (stopped, detail) => {
    render(<AiPausedNotice stopped={stopped} />);
    expect(screen.getByRole("status")).toHaveTextContent("AI features paused until next month");
    expect(screen.getByRole("status")).toHaveTextContent(detail);
  });
});
