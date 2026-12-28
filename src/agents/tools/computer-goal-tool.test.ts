import { describe, expect, it } from "vitest";
import type { AgentToolResult } from "../runtime/index.js";
import { createComputerGoalTool } from "./computer-goal-tool.js";

function toolResult(value: Record<string, unknown>): AgentToolResult<unknown> {
  return {
    content: [{ type: "text", text: JSON.stringify(value) }],
    details: { result: value },
  } as AgentToolResult<unknown>;
}

describe("computer_goal tool", () => {
  it("requires explicit selection when multiple controllable windows exist", async () => {
    const calls: Record<string, unknown>[] = [];
    const computerTool = {
      execute: async (_id: string, params: unknown) => {
        const input = params as Record<string, unknown>;
        calls.push(input);
        if (input.action === "list_windows") {
          return toolResult({
            windows: [
              { windowRef: "window-a", title: "Editor" },
              { windowRef: "window-b", title: "Browser" },
            ],
          });
        }
        throw new Error("No window action should run before selection");
      },
    };
    const tool = createComputerGoalTool({
      computerTool: computerTool as never,
      resolveComplete: async () => async () => ({ text: '{"action":{"kind":"done","summary":"done"}}' }),
    });
    const execute = (tool as unknown as {
      execute: (id: string, args: unknown) => Promise<AgentToolResult<unknown>>;
    }).execute;
    const result = await execute("goal-call", { goal: "Inspect the page" });
    const payload = JSON.parse(result.content.find((part) => part.type === "text")?.text ?? "{}");

    expect(payload).toMatchObject({
      status: "needs_window_selection",
      windows: [{ windowRef: "window-a" }, { windowRef: "window-b" }],
    });
    expect(calls).toHaveLength(1);
  });

  it("uses the only controllable window and binds actions to a fresh observation", async () => {
    const calls: Record<string, unknown>[] = [];
    let observations = 0;
    const computerTool = {
      execute: async (_id: string, params: unknown) => {
        const input = params as Record<string, unknown>;
        calls.push(input);
        if (input.action === "list_windows") {
          return toolResult({ windows: [{ windowRef: "window-a", title: "Editor" }] });
        }
        if (input.action === "get_window_state") {
          observations++;
          return toolResult({
            observationId: `observation-${observations}`,
            elements: [{ elementRef: "element-1", role: "button", label: "Open" }],
          });
        }
        return toolResult({ ok: true });
      },
    };
    const replies = [
      '{"action":{"kind":"click","ref":"element-1"},"expect":{"changed":true}}',
      '{"action":{"kind":"done","summary":"Opened"}}',
    ];
    const tool = createComputerGoalTool({
      computerTool: computerTool as never,
      resolveComplete: async () => async () => ({ text: replies.shift() ?? "" }),
    });
    const execute = (tool as unknown as {
      execute: (id: string, args: unknown) => Promise<AgentToolResult<unknown>>;
    }).execute;
    const result = await execute("goal-call", { goal: "Open the item" });
    const payload = JSON.parse(result.content.find((part) => part.type === "text")?.text ?? "{}");
    const click = calls.find((call) => call.action === "left_click");

    expect(payload.status).toBe("done");
    expect(click).toMatchObject({
      action: "left_click",
      windowRef: "window-a",
      elementRef: "element-1",
      observationId: "observation-1",
    });
    expect(observations).toBeGreaterThanOrEqual(2);
  });

  it("does not execute a sensitive desktop action when the user declines approval", async () => {
    const calls: Record<string, unknown>[] = [];
    const computerTool = {
      execute: async (_id: string, params: unknown) => {
        const input = params as Record<string, unknown>;
        calls.push(input);
        if (input.action === "list_windows") { return toolResult({ windows: [{ windowRef: "window-a", title: "Settings" }] }); }
        if (input.action === "get_window_state") {
          return toolResult({
            observationId: "observation-sensitive",
            elements: [{ elementRef: "element-delete", role: "button", label: "Delete account" }],
          });
        }
        return toolResult({ ok: true });
      },
    };
    const askUserTool = {
      execute: async () => ({
        content: [{ type: "text", text: JSON.stringify({ status: "answered", answers: { answers: { desktop_action: ["Cancel this action"] } } }) }],
        details: { status: "answered", answers: { answers: { desktop_action: ["Cancel this action"] } } },
      }),
    };
    const replies = [
      '{"action":{"kind":"click","ref":"element-delete"}}',
      '{"action":{"kind":"fail","reason":"User declined the sensitive action."}}',
    ];
    const tool = createComputerGoalTool({
      computerTool: computerTool as never,
      askUserTool: askUserTool as never,
      resolveComplete: async () => async () => ({ text: replies.shift() ?? '{"action":{"kind":"fail","reason":"No further action."}}' }),
    });
    const execute = (tool as unknown as {
      execute: (id: string, args: unknown) => Promise<AgentToolResult<unknown>>;
    }).execute;
    const result = await execute("goal-sensitive", { goal: "Delete the account" });
    const payload = JSON.parse(result.content.find((part) => part.type === "text")?.text ?? "{}");

    expect(payload.status).not.toBe("done");
    expect(calls.some((call) => call.action === "left_click")).toBe(false);
  });

  it("executes a sensitive desktop action only after explicit approval", async () => {
    const calls: Record<string, unknown>[] = [];
    const computerTool = {
      execute: async (_id: string, params: unknown) => {
        const input = params as Record<string, unknown>;
        calls.push(input);
        if (input.action === "list_windows") { return toolResult({ windows: [{ windowRef: "window-a", title: "Settings" }] }); }
        if (input.action === "get_window_state") {
          return toolResult({
            observationId: "observation-sensitive",
            elements: [{ elementRef: "element-delete", role: "button", label: "Delete account" }],
          });
        }
        return toolResult({ ok: true });
      },
    };
    const askUserTool = {
      execute: async () => ({
        content: [{ type: "text", text: JSON.stringify({ status: "answered", answers: { answers: { desktop_action: ["Approve this desktop action"] } } }) }],
        details: { status: "answered", answers: { answers: { desktop_action: ["Approve this desktop action"] } } },
      }),
    };
    const replies = [
      '{"action":{"kind":"click","ref":"element-delete"}}',
      '{"action":{"kind":"done","summary":"Deleted the requested item"}}',
    ];
    const tool = createComputerGoalTool({
      computerTool: computerTool as never,
      askUserTool: askUserTool as never,
      resolveComplete: async () => async () => ({ text: replies.shift() ?? "" }),
    });
    const execute = (tool as unknown as {
      execute: (id: string, args: unknown) => Promise<AgentToolResult<unknown>>;
    }).execute;
    const result = await execute("goal-sensitive-approved", { goal: "Delete the requested item" });
    const payload = JSON.parse(result.content.find((part) => part.type === "text")?.text ?? "{}");

    expect(payload.status).toBe("done");
    expect(calls.some((call) => call.action === "left_click")).toBe(true);
  });


  it("sends key combinations in the computer tool's text field", async () => {
    const calls: Record<string, unknown>[] = [];
    let observations = 0;
    const computerTool = {
      execute: async (_id: string, params: unknown) => {
        const input = params as Record<string, unknown>;
        calls.push(input);
        return input.action === "get_window_state"
          ? toolResult({ observationId: `o${++observations}`, elements: [] })
          : toolResult({ ok: true });
      },
    };
    const replies = ['{"action":{"kind":"key","keys":"ctrl+l"}}', '{"action":{"kind":"done","summary":"ok"}}'];
    const tool = createComputerGoalTool({
      computerTool: computerTool as never,
      resolveComplete: async () => async () => ({ text: replies.shift() ?? "" }),
    });
    await tool.execute("goal-call", { goal: "Focus the address bar", windowRef: "w" });
    expect(calls.find((call) => call.action === "key")).toMatchObject({ text: "ctrl+l" });
  });
});
