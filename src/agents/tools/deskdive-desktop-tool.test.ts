import { expect, it, vi } from "vitest";
import {
  createDeskDiveDesktopTool,
  type DeskDiveMcpClient,
} from "./deskdive-desktop-tool.js";

function fixture() {
  const calls: Array<{ name: string; arguments: Record<string, unknown> }> = [];
  const client: DeskDiveMcpClient = {
    listTools: vi.fn(async () => ({
      tools: ["desktop_observe", "desktop_act", "session_status", "session_stop"].map((name) => ({ name })),
    })),
    callTool: vi.fn(async (input) => {
      calls.push(input);
      if (input.name === "desktop_observe") {
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({
                observation_id: 7,
                envelope: {
                  session_id: "session-1",
                  generation_id: 2,
                  seq: 9,
                  command_id: "mcp-9",
                  scene_revision: 4,
                  observation_id: 7,
                },
              }),
            },
            { type: "image", data: "aGVsbG8=", mimeType: "image/jpeg" },
          ],
        };
      }
      if (input.name === "desktop_act") {
        return {
          content: [{ type: "text", text: JSON.stringify({ status: "reviewing", reason: "Awaiting confirmation on the desktop" }) }],
          structuredContent: { status: "reviewing", reason: "Awaiting confirmation on the desktop" },
        };
      }
      return {
        content: [{ type: "text", text: JSON.stringify({ state: input.name === "session_stop" ? "terminated" : "running" }) }],
      };
    }),
    close: vi.fn(async () => undefined),
  };
  return { client, calls };
}

it("observes through DeskDive and forwards its screenshot to the model", async () => {
  const { client, calls } = fixture();
  const tool = createDeskDiveDesktopTool({ createClient: async () => client });
  const result = await tool.execute("observe", {
    action: "observe",
    monitorId: "primary",
    maxSize: [1280, 720],
  });
  expect(calls[0]).toEqual({
    name: "desktop_observe",
    arguments: { monitor_id: "primary", max_size: [1280, 720] },
  });
  expect(result.content).toContainEqual({
    type: "image",
    data: "aGVsbG8=",
    mimeType: "image/jpeg",
  });
});

it("grounds one action in the latest observation and preserves DeskDive local confirmation", async () => {
  const { client, calls } = fixture();
  const tool = createDeskDiveDesktopTool({ createClient: async () => client });
  await tool.execute("observe", { action: "observe" });
  const result = await tool.execute("click", {
    action: "act",
    command: {
      click: {
        target: { point: { x: 0.5, y: 0.5 } },
        button: "left",
        count: 1,
      },
    },
  });
  expect(calls.at(-1)).toEqual({
    name: "desktop_act",
    arguments: {
      envelope: {
        session_id: "session-1",
        generation_id: 2,
        seq: 9,
        command_id: "mcp-9",
        scene_revision: 4,
        observation_id: 7,
      },
      action: {
        click: {
          target: { point: { x: 0.5, y: 0.5 } },
          button: "left",
          count: 1,
        },
      },
    },
  });
  expect(result.details).toMatchObject({ status: "reviewing" });
  expect(calls.at(-1)?.arguments).not.toHaveProperty("confirm");
});

it("requires a fresh observation and rejects multiple or unsupported action keys", async () => {
  const { client, calls } = fixture();
  const tool = createDeskDiveDesktopTool({ createClient: async () => client });
  await expect(tool.execute("act", {
    action: "act",
    command: { click: { target: { point: { x: 0.2, y: 0.3 } }, button: "left", count: 1 } },
  })).rejects.toThrow(/Observe the desktop/);
  await tool.execute("observe", { action: "observe" });
  await expect(tool.execute("two-actions", {
    action: "act",
    command: {
      click: { target: { point: { x: 0.2, y: 0.3 } }, button: "left", count: 1 },
      key: { chord: ["CTRL", "S"] },
    },
  })).rejects.toThrow(/exactly one supported/);
  expect(calls.filter((call) => call.name === "desktop_act")).toHaveLength(0);
});

it("exposes explicit stop and closes its MCP process at run cleanup", async () => {
  const { client, calls } = fixture();
  let cleanup: ((reason: string) => Promise<void>) | undefined;
  const tool = createDeskDiveDesktopTool({
    createClient: async () => client,
    registerRunCleanup: (fn) => { cleanup = fn; },
  });
  await tool.execute("observe", { action: "observe" });
  await tool.execute("stop", { action: "stop" });
  expect(calls.at(-1)).toEqual({ name: "session_stop", arguments: {} });
  await expect(tool.execute("act-after-stop", {
    action: "act",
    command: { click: { target: { point: { x: 0.1, y: 0.1 } }, button: "left", count: 1 } },
  })).rejects.toThrow(/Observe the desktop/);
  await cleanup?.("test-complete");
  expect(client.close).toHaveBeenCalledOnce();
});

it("sends DeskDive Stop when the parent action signal is cancelled", async () => {
  const calls: Array<{ name: string; arguments: Record<string, unknown> }> = [];
  let finishAction: ((value: { content: Array<{ type: string; text: string }> }) => void) | undefined;
  const client: DeskDiveMcpClient = {
    listTools: vi.fn(async () => ({
      tools: ["desktop_observe", "desktop_act", "session_status", "session_stop"].map((name) => ({ name })),
    })),
    callTool: vi.fn(async (input) => {
      calls.push(input);
      if (input.name === "desktop_observe") {
        return { content: [{ type: "text", text: JSON.stringify({ envelope: { session_id: "s", generation_id: 1, seq: 1, command_id: "c", scene_revision: 1 } }) }] };
      }
      if (input.name === "desktop_act") {
        return await new Promise<{ content: Array<{ type: string; text: string }> }>((resolve) => {
          finishAction = resolve;
        });
      }
      return { content: [{ type: "text", text: "{}" }] };
    }),
    close: vi.fn(async () => undefined),
  };
  const tool = createDeskDiveDesktopTool({ createClient: async () => client });
  await tool.execute("observe", { action: "observe" });
  const controller = new AbortController();
  const pending = tool.execute("act", {
    action: "act",
    command: { click: { target: { point: { x: 0.3, y: 0.4 } }, button: "left", count: 1 } },
  }, controller.signal);
  await Promise.resolve();
  controller.abort(new Error("parent cancelled"));
  await expect(pending).rejects.toThrow(/parent cancelled/);
  expect(calls.some((call) => call.name === "session_stop")).toBe(true);
  finishAction?.({ content: [{ type: "text", text: '{"status":"executed"}' }] });
});

it("blocks text injection because the DeskDive observation cannot verify the focused field", async () => {
  const { client, calls } = fixture();
  const tool = createDeskDiveDesktopTool({ createClient: async () => client });
  await tool.execute("observe", { action: "observe" });
  await expect(tool.execute("type", {
    action: "act",
    command: { text: "sample text" },
  })).rejects.toThrow(/exactly one supported/);
  expect(calls.filter((call) => call.name === "desktop_act")).toHaveLength(0);
});

it("invalidates the previous action envelope when a fresh observation fails", async () => {
  const calls: Array<{ name: string; arguments: Record<string, unknown> }> = [];
  let failObserve = false;
  const client: DeskDiveMcpClient = {
    listTools: vi.fn(async () => ({
      tools: ["desktop_observe", "desktop_act", "session_status", "session_stop"].map((name) => ({ name })),
    })),
    callTool: vi.fn(async (input) => {
      calls.push(input);
      if (input.name === "desktop_observe") {
        if (failObserve) return { isError: true, content: [{ type: "text", text: "capture failed" }] };
        return { content: [{ type: "text", text: JSON.stringify({ envelope: { session_id: "s", generation_id: 1, seq: 1, command_id: "c", scene_revision: 1 } }) }] };
      }
      return { content: [{ type: "text", text: "{}" }] };
    }),
    close: vi.fn(async () => undefined),
  };
  const tool = createDeskDiveDesktopTool({ createClient: async () => client });
  await tool.execute("observe-first", { action: "observe" });
  failObserve = true;
  await tool.execute("observe-fails", { action: "observe" });
  await expect(tool.execute("act-stale", {
    action: "act",
    command: { click: { target: { point: { x: 0.5, y: 0.5 } }, button: "left", count: 1 } },
  })).rejects.toThrow(/Observe the desktop immediately/);
  expect(calls.filter((call) => call.name === "desktop_act")).toHaveLength(0);
});

it("closes a client whose MCP tool discovery fails and permits a later retry", async () => {
  const failedClient: DeskDiveMcpClient = {
    listTools: vi.fn(async () => { throw new Error("MCP handshake failed"); }),
    callTool: vi.fn(async () => ({ content: [] })),
    close: vi.fn(async () => undefined),
  };
  const working = fixture();
  let attempts = 0;
  const tool = createDeskDiveDesktopTool({
    createClient: async () => {
      attempts += 1;
      return attempts === 1 ? failedClient : working.client;
    },
  });
  await expect(tool.execute("status-fails", { action: "status" })).rejects.toThrow(/MCP handshake failed/);
  expect(failedClient.close).toHaveBeenCalledOnce();
  await tool.execute("status-retry", { action: "status" });
  expect(attempts).toBe(2);
});
