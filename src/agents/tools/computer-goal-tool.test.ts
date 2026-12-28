import { describe, expect, it } from "vitest";
import { createComputerGoalTool } from "./computer-goal-tool.js";

type Params = Record<string, unknown>;

function setup(options: { reply: string; windows?: number; label?: string }) {
  const calls: Params[] = [];
  let observations = 0;
  const computerTool = {
    label: "Computer",
    name: "computer",
    description: "fake",
    parameters: {},
    execute: async (_id: string, raw: unknown) => {
      const params = raw as Params;
      calls.push(params);
      const result =
        params.action === "list_windows"
          ? {
              ok: true,
              details: {
                windows: Array.from({ length: options.windows ?? 1 }, (_, i) => ({
                  windowRef: `w${i + 1}`,
                })),
              },
            }
          : params.action === "get_window_state"
            ? {
                ok: true,
                observation: {
                  observationId: `o${++observations}`,
                  elements: [{ elementRef: "e1", role: "button", label: options.label ?? "Save" }],
                },
              }
            : { ok: true };
      return { content: [], details: { result } };
    },
  };
  const tool = createComputerGoalTool({
    computerTool: computerTool as never,
    resolveComplete: async () => async () => ({ text: options.reply }),
  });
  return { tool, calls };
}

const done = '{"action":{"kind":"done","summary":"saved"}}';

describe("computer_goal tool", () => {
  it("selects the only window and finishes", async () => {
    const { tool, calls } = setup({ reply: done });
    const result = await tool.execute("t1", { goal: "save" });
    expect(result.details).toMatchObject({ status: "done", summary: "saved" });
    expect(calls[1]).toMatchObject({ action: "get_window_state", windowRef: "w1" });
  });

  it("asks which window when several are open", async () => {
    const { tool, calls } = setup({ reply: done, windows: 2 });
    const result = await tool.execute("t2", { goal: "save" });
    expect(result.content[0]).toMatchObject({
      text: expect.stringContaining("needs_window_selection"),
    });
    expect(calls).toHaveLength(1);
  });

  it("denies sensitive clicks because no approver is wired", async () => {
    const { tool, calls } = setup({
      reply: '{"action":{"kind":"click","ref":"e1"}}',
      label: "Delete account",
    });
    const result = await tool.execute("t3", { goal: "x", windowRef: "w1", maxSteps: 3 });
    expect(calls.some((c) => c.action === "left_click")).toBe(false);
    expect(result.details).toMatchObject({ status: "step_limit" });
  });
});
