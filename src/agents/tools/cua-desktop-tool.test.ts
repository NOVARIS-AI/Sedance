import { beforeEach, expect, it, vi } from "vitest";
import {
  createCuaDesktopTool,
  type CuaDesktopMcpClient,
} from "./cua-desktop-tool.js";

const toolNames = [
  "list_apps", "list_windows", "get_window_state", "verify_state", "click",
  "double_click", "right_click", "type_text", "press_key", "hotkey",
  "set_value", "scroll", "drag", "set_agent_cursor_enabled", "move_cursor",
];

function fixture() {
  const calls: Array<{ name: string; arguments: Record<string, unknown> }> = [];
  const client: CuaDesktopMcpClient = {
    listTools: vi.fn(async () => ({ tools: toolNames.map((name) => ({ name })) })),
    callTool: vi.fn(async (input) => {
      calls.push(input);
      if (input.name === "get_window_state") {
        return {
          content: [
            { type: "text", text: "CapCut window snapshot" },
            { type: "image", data: "aGVsbG8=", mimeType: "image/png" },
          ],
          structuredContent: {
            ui_tree_revision: 9,
            snapshot_id: "s0001",
            elements: [
              { element_token: "s0001:1", label: "Export", role: "button" },
              { element_token: "s0001:2", label: "Timeline", role: "group" },
              { element_token: "s0001:3", label: "Password", role: "text field" },
              { element_token: "s0001:4", role: "textbox" },
            ],
          },
        };
      }
      return { content: [{ type: "text", text: "ok" }] };
    }),
    close: vi.fn(async () => undefined),
  };
  return { client, calls };
}

beforeEach(() => vi.clearAllMocks());

it("discovers windows and returns screenshot plus accessibility image blocks", async () => {
  const { client, calls } = fixture();
  const tool = createCuaDesktopTool({ createClient: async () => client });

  await tool.execute("windows", { tool: "list_windows" });
  const result = await tool.execute("observe", {
    tool: "get_window_state",
    arguments: { pid: 42, window_id: 7 },
  });

  expect(calls[0]).toMatchObject({ name: "list_windows", arguments: {} });
  expect(calls[1]).toMatchObject({
    name: "get_window_state",
    arguments: {
      pid: 42,
      window_id: 7,
      include_screenshot: true,
      tree_format: "elements",
    },
  });
  expect(result.content).toContainEqual({
    type: "image",
    data: "aGVsbG8=",
    mimeType: "image/png",
  });
});

it("forces exact-window background delivery and the latest UI tree revision", async () => {
  const { client, calls } = fixture();
  const tool = createCuaDesktopTool({ createClient: async () => client });
  await tool.execute("observe", {
    tool: "get_window_state",
    arguments: { pid: 42, window_id: 7 },
  });

  await tool.execute("click", {
    tool: "click",
    arguments: {
      target: { kind: "window", pid: 42, window_id: 7 },
      element_token: "s0001:2",
    },
  });

  expect(calls.at(-1)).toMatchObject({
    name: "click",
    arguments: {
      target: { kind: "window", pid: 42, window_id: 7 },
      element_token: "s0001:2",
      delivery_mode: "background",
      ui_tree_revision: 9,
    },
  });
});

it("requires a real interactive approval before a consequential UI action", async () => {
  const noApproval = fixture();
  const blockedTool = createCuaDesktopTool({ createClient: async () => noApproval.client });
  await blockedTool.execute("observe", {
    tool: "get_window_state",
    arguments: { pid: 42, window_id: 7 },
  });
  const blocked = await blockedTool.execute("export", {
    tool: "click",
    arguments: {
      target: { kind: "window", pid: 42, window_id: 7 },
      element_token: "s0001:1",
    },
  });
  expect(blocked.details).toMatchObject({ status: "blocked", reason: "approval_prompt_unavailable" });
  expect(noApproval.calls.at(-1)?.name).toBe("get_window_state");

  const approved = fixture();
  const askUserTool = {
    execute: vi.fn(async () => ({
      content: [{ type: "text" as const, text: "answered" }],
      details: {
        status: "answered",
        answers: { answers: { desktop_action: ["Approve this desktop action"] } },
      },
    })),
  } as unknown as import("./common.js").AnyAgentTool;
  const tool = createCuaDesktopTool({ createClient: async () => approved.client, askUserTool });
  await tool.execute("observe", {
    tool: "get_window_state",
    arguments: { pid: 42, window_id: 7 },
  });
  const result = await tool.execute("export", {
    tool: "click",
    arguments: {
      target: { kind: "window", pid: 42, window_id: 7 },
      element_token: "s0001:1",
      confirmed: true,
    },
  });
  expect(askUserTool.execute).toHaveBeenCalledOnce();
  expect(approved.calls.at(-1)?.name).toBe("click");
});

it("requires approval for state-changing keyboard shortcuts", async () => {
  const { client, calls } = fixture();
  const askUserTool = {
    execute: vi.fn(async () => ({
      content: [{ type: "text" as const, text: "answered" }],
      details: {
        status: "answered",
        answers: { answers: { desktop_action: ["Approve this desktop action"] } },
      },
    })),
  } as unknown as import("./common.js").AnyAgentTool;
  const tool = createCuaDesktopTool({ createClient: async () => client, askUserTool });
  await tool.execute("observe", {
    tool: "get_window_state",
    arguments: { pid: 42, window_id: 7 },
  });
  await tool.execute("save", {
    tool: "press_key",
    arguments: {
      target: { kind: "window", pid: 42, window_id: 7 },
      key: "CTRL+S",
    },
  });
  expect(askUserTool.execute).toHaveBeenCalledOnce();
  expect(calls.at(-1)?.name).toBe("press_key");
});

it("does not dispatch a consequential action after the user declines", async () => {
  const { client, calls } = fixture();
  const askUserTool = {
    execute: vi.fn(async () => ({
      content: [{ type: "text" as const, text: "answered" }],
      details: {
        status: "answered",
        answers: { answers: { desktop_action: ["Cancel this action"] } },
      },
    })),
  } as unknown as import("./common.js").AnyAgentTool;
  const tool = createCuaDesktopTool({ createClient: async () => client, askUserTool });
  await tool.execute("observe", {
    tool: "get_window_state",
    arguments: { pid: 42, window_id: 7 },
  });
  const result = await tool.execute("export", {
    tool: "click",
    arguments: {
      target: { kind: "window", pid: 42, window_id: 7 },
      element_token: "s0001:1",
    },
  });
  expect(result.details).toMatchObject({ status: "blocked", reason: "user_declined_or_prompt_unanswered" });
  expect(calls.at(-1)?.name).toBe("get_window_state");
});

it("blocks desktop typing when the element has only a generic textbox role", async () => {
  const { client, calls } = fixture();
  const tool = createCuaDesktopTool({ createClient: async () => client });
  await tool.execute("observe", {
    tool: "get_window_state",
    arguments: { pid: 42, window_id: 7 },
  });
  const result = await tool.execute("type-generic", {
    tool: "type_text",
    arguments: {
      target: { kind: "window", pid: 42, window_id: 7 },
      element_token: "s0001:4",
      text: "private value",
    },
  });
  expect(result.details).toMatchObject({ status: "blocked", reason: "sensitive_field" });
  expect(calls.at(-1)?.name).toBe("get_window_state");
});

it("refuses password and unverified text-field typing", async () => {
  const { client, calls } = fixture();
  const tool = createCuaDesktopTool({ createClient: async () => client });
  await tool.execute("observe", {
    tool: "get_window_state",
    arguments: { pid: 42, window_id: 7 },
  });

  const result = await tool.execute("type-secret", {
    tool: "type_text",
    arguments: {
      target: { kind: "window", pid: 42, window_id: 7 },
      element_token: "s0001:3",
      text: "not-a-secret",
    },
  });

  expect(result.content[0]).toMatchObject({ type: "text", text: expect.stringMatching(/verified non-sensitive field/i) });
  expect(calls.at(-1)?.name).toBe("get_window_state");

  const unverified = await tool.execute("type-unknown", {
    tool: "type_text",
    arguments: {
      target: { kind: "window", pid: 42, window_id: 7 },
      text: "do not send to unknown focus",
    },
  });
  expect(unverified.details).toMatchObject({ status: "blocked", reason: "unverified_text_target" });
  expect(calls.at(-1)?.name).toBe("get_window_state");
});

it("requires a fresh observation before acting and closes the MCP client at run cleanup", async () => {
  const { client, calls } = fixture();
  let cleanup: ((reason: string) => Promise<void>) | undefined;
  const tool = createCuaDesktopTool({
    createClient: async () => client,
    registerRunCleanup: (fn) => { cleanup = fn; },
  });

  await expect(tool.execute("click", {
    tool: "click",
    arguments: { target: { kind: "window", pid: 42, window_id: 7 }, x: 10, y: 20 },
  })).rejects.toThrow(/Observe this exact window/);
  expect(calls).toHaveLength(0);

  await tool.execute("windows", { tool: "list_windows" });
  await cleanup?.("test-complete");
  expect(client.close).toHaveBeenCalledOnce();
});
