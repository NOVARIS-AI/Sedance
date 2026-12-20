import { describe, expect, it, vi } from "vitest";
import type { ComputerAction } from "./computer-use-session.js";
import {
  createCuaComputerUseAdapter,
  type CuaDriverClient,
} from "./cua-driver-adapter.js";

function makeClient() {
  const client: CuaDriverClient = {
    getWindowState: vi.fn(async () => ({
      snapshotId: "capture-1",
      appName: "CapCut",
      windowTitle: "Editor",
      capturedAtMs: Date.now(),
      width: 1000,
      height: 700,
      elements: [{
        token: "capture-1:4",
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
    moveAgentCursor: vi.fn(async () => undefined),
  };
  return client;
}

describe("CUA Driver adapter", () => {
  it("observes accessibility and screenshot state and supports a hidden agent cursor", async () => {
    const client = makeClient();
    const { driver } = createCuaComputerUseAdapter({
      client,
      target: { pid: 42, windowId: "window-1" },
    });

    const snapshot = await driver.observe(new AbortController().signal);
    await driver.setAgentCursor?.(false);

    expect(snapshot).toMatchObject({
      id: "capture-1",
      appName: "CapCut",
      capabilities: { accessibility: true, backgroundInput: true, screenshot: true },
    });
    expect(client.getWindowState).toHaveBeenCalledWith({
      pid: 42, windowId: "window-1", includeScreenshot: true, treeFormat: "elements",
    });
    expect(client.setAgentCursorEnabled).toHaveBeenCalledWith({
      pid: 42, windowId: "window-1", enabled: false,
    });
  });

  it("moves the independent cursor to an accessibility target without requiring it for actions", async () => {
    const client = makeClient();
    client.getWindowState = vi.fn(async () => ({
      snapshotId: "capture-1",
      appName: "CapCut",
      windowTitle: "Editor",
      capturedAtMs: Date.now(),
      width: 1000,
      height: 700,
      elements: [{
        token: "capture-1:4",
        role: "button",
        label: "Import",
        enabled: true,
        actions: ["press"],
        bounds: { x: 100, y: 40, width: 80, height: 30 },
      }],
      screenshot: new Uint8Array([1, 2, 3]),
      backgroundInput: true,
    }));
    const { driver } = createCuaComputerUseAdapter({
      client,
      target: { pid: 42, windowId: "window-1" },
    });
    await driver.observe(new AbortController().signal);
    await driver.setAgentCursor?.(true, {
      kind: "element",
      token: "capture-1:4",
      snapshotId: "capture-1",
    });

    expect(client.moveAgentCursor).toHaveBeenCalledWith({
      pid: 42,
      windowId: "window-1",
      x: 140,
      y: 55,
      cursorId: "sedance",
      scope: "window",
    });
  });

  it("uses accessibility tokens before pixel coordinates and requests background delivery", async () => {
    const client = makeClient();
    const { driver, executor } = createCuaComputerUseAdapter({
      client,
      target: { pid: 42, windowId: "window-1" },
    });
    await driver.observe(new AbortController().signal);

    const action: ComputerAction = {
      id: "click-import",
      kind: "click",
      payload: { targetKind: "element", elementToken: "capture-1:4", snapshotId: "capture-1", button: "left" },
    };
    await expect(executor.execute(action, new AbortController().signal)).resolves.toMatchObject({ status: "completed" });
    expect(client.click).toHaveBeenCalledWith({
      pid: 42,
      windowId: "window-1",
      elementToken: "capture-1:4",
      button: "left",
      deliveryMode: "background",
    });
  });

  it("rejects actions tied to an outdated screenshot", async () => {
    const client = makeClient();
    const { driver, executor } = createCuaComputerUseAdapter({
      client,
      target: { pid: 42, windowId: "window-1" },
    });
    await driver.observe(new AbortController().signal);
    const action: ComputerAction = {
      id: "stale-click",
      kind: "click",
      payload: { targetKind: "pixel", x: 200, y: 100, snapshotId: "older-capture" },
    };

    await expect(executor.execute(action, new AbortController().signal)).resolves.toMatchObject({
      status: "failed",
      message: expect.stringMatching(/stale desktop snapshot/),
    });
    expect(client.click).not.toHaveBeenCalled();
  });

  it("routes modifier shortcuts through hotkey and keeps the physical pointer out of the action", async () => {
    const client = makeClient();
    const { driver, executor } = createCuaComputerUseAdapter({
      client,
      target: { pid: 42, windowId: "window-1" },
    });
    await driver.observe(new AbortController().signal);

    await executor.execute({
      id: "save",
      kind: "key",
      payload: { key: "s", modifiers: ["ctrl"] },
    }, new AbortController().signal);

    expect(client.hotkey).toHaveBeenCalledWith({
      pid: 42, windowId: "window-1", keys: ["ctrl", "s"], deliveryMode: "background",
    });
    expect(client.pressKey).not.toHaveBeenCalled();
  });
});
