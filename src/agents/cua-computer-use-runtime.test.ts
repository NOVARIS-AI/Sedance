import { expect, it, vi } from "vitest";
import { createCuaComputerUseRuntime } from "./cua-computer-use-runtime.js";
import type { CuaDriverClient } from "./cua-driver-adapter.js";

it("wires CUA actions through the shared ComputerSession safety policy", async () => {
  const client: CuaDriverClient = {
    getWindowState: vi.fn(async () => ({
      snapshotId: "runtime-snapshot",
      appName: "CapCut",
      windowTitle: "Editor",
      capturedAtMs: Date.now(),
      width: 900,
      height: 600,
      elements: [{
        token: "runtime-snapshot:1",
        role: "button",
        label: "Import",
        enabled: true,
        actions: ["press"],
      }],
      screenshot: new Uint8Array([1, 2, 3]),
      backgroundInput: true,
    })),
    click: vi.fn(async () => ({ delivered: true })),
    typeText: vi.fn(async () => ({ delivered: true })),
    pressKey: vi.fn(async () => ({ delivered: true })),
    hotkey: vi.fn(async () => ({ delivered: true })),
    scroll: vi.fn(async () => ({ delivered: true })),
    drag: vi.fn(async () => ({ delivered: true })),
    setAgentCursorEnabled: vi.fn(async () => undefined),
  };
  const safety = { review: vi.fn(async () => ({ decision: "allow" as const })) };
  const runtime = createCuaComputerUseRuntime({
    client,
    target: { pid: 10, windowId: "capcut-main" },
    safety,
  });

  const result = await runtime.runTask({
    goal: "Import the selected video.",
    planner: {
      next: vi.fn()
        .mockResolvedValueOnce({
          explanation: "Press the visible Import button.",
          intent: {
            kind: "click",
            target: { kind: "element", token: "runtime-snapshot:1", snapshotId: "runtime-snapshot" },
          },
        })
        .mockResolvedValueOnce({
          explanation: "The import action has completed.",
          intent: { kind: "finish", summary: "Import action delivered." },
        }),
    },
  });

  expect(result).toMatchObject({ status: "completed", steps: 1 });
  expect(safety.review).toHaveBeenCalledOnce();
  expect(client.click).toHaveBeenCalledWith(expect.objectContaining({
    elementToken: "runtime-snapshot:1",
    deliveryMode: "background",
  }));
  runtime.stop();
});
