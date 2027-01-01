import { describe, expect, it, vi } from "vitest";
import type { ComputerSession, ComputerAction, ComputerActionResult } from "./computer-use-session.js";
import {
  runComputerUiTask,
  type ComputerUiDriver,
  type ComputerUiPlanner,
  type ComputerUiSnapshot,
} from "./computer-use-orchestrator.js";

function snapshot(id: string): ComputerUiSnapshot {
  return {
    id,
    appName: "CapCut",
    windowTitle: "Project editor",
    capturedAtMs: Date.now(),
    width: 1280,
    height: 720,
    elements: [
      { token: `${id}:1`, role: "button", label: "Import", enabled: true, actions: ["press"] },
    ],
    screenshot: new Uint8Array([1, 2, 3]),
    capabilities: { accessibility: true, backgroundInput: true, screenshot: true },
  };
}

function sessionMock(submitAction = vi.fn(async (_action: ComputerAction): Promise<ComputerActionResult> => ({ status: "completed" }))) {
  const session = {
    isRunning: () => true,
    hasUserControl: () => false,
    submitAction,
  } as unknown as ComputerSession;
  return { session, submitAction };
}

describe("goal-driven computer UI orchestration", () => {
  it("works with the agent cursor hidden and re-observes after every action", async () => {
    const first = snapshot("snap-1");
    const second = snapshot("snap-2");
    const observe = vi.fn()
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce(second);
    const cursor = vi.fn(async () => undefined);
    const driver: ComputerUiDriver = { observe, setAgentCursor: cursor };
    const planner: ComputerUiPlanner = {
      next: vi.fn()
        .mockResolvedValueOnce({
          explanation: "Find and press the Import button.",
          intent: { kind: "click", target: { kind: "element", token: "snap-1:1", snapshotId: "snap-1" } },
        })
        .mockResolvedValueOnce({ explanation: "The requested work is complete.", intent: { kind: "finish", summary: "Finished." } }),
    };
    const { session, submitAction } = sessionMock();

    const result = await runComputerUiTask({
      goal: "Import a video and prepare a short edit.",
      planner,
      driver,
      session,
      cursor: "hidden",
    });

    expect(result).toMatchObject({ status: "completed", summary: "Finished.", steps: 1 });
    expect(observe).toHaveBeenCalledTimes(2);
    expect(submitAction).toHaveBeenCalledOnce();
    expect(submitAction.mock.calls[0][0]).toMatchObject({
      kind: "click",
      payload: { targetKind: "element", elementToken: "snap-1:1", snapshotId: "snap-1" },
    });
    expect(cursor).toHaveBeenNthCalledWith(1, false);
    expect(cursor).toHaveBeenLastCalledWith(false);
  });

  it("refuses accessibility targets that are not in the current snapshot", async () => {
    const current = snapshot("fresh");
    const driver: ComputerUiDriver = { observe: vi.fn().mockResolvedValue(current) };
    const planner: ComputerUiPlanner = {
      next: vi.fn().mockResolvedValue({
        explanation: "Click a stale button.",
        intent: { kind: "click", target: { kind: "element", token: "old:7", snapshotId: "fresh" } },
      }),
    };
    const { session, submitAction } = sessionMock();

    const result = await runComputerUiTask({
      goal: "Edit the video.",
      planner,
      driver,
      session,
      cursor: "hidden",
    });

    expect(result.status).toBe("failed");
    expect(result.summary).toMatch(/missing or disabled/);
    expect(submitAction).not.toHaveBeenCalled();
  });

  it("marks approval-sensitive steps for the existing session safety policy", async () => {
    const current = snapshot("snap-approval");
    const driver: ComputerUiDriver = { observe: vi.fn().mockResolvedValue(current) };
    const planner: ComputerUiPlanner = {
      next: vi.fn().mockResolvedValue({
        explanation: "Publish the finished project.",
        requiresApproval: true,
        intent: { kind: "click", target: { kind: "element", token: "snap-approval:1", snapshotId: "snap-approval" } },
      }),
    };
    const { session, submitAction } = sessionMock();

    await runComputerUiTask({
      goal: "Prepare and publish the finished edit.",
      planner,
      driver,
      session,
      cursor: "visible",
    });

    expect(submitAction.mock.calls[0][0]).toMatchObject({ requiresApproval: true });
  });

  it("stops when the user takes control", async () => {
    const current = snapshot("snap-user");
    const session = {
      isRunning: () => true,
      hasUserControl: () => true,
      submitAction: vi.fn(),
    } as unknown as ComputerSession;
    const planner: ComputerUiPlanner = { next: vi.fn() };
    const result = await runComputerUiTask({
      goal: "Move clips on the timeline.",
      planner,
      driver: { observe: vi.fn().mockResolvedValue(current) },
      session,
      cursor: "hidden",
    });

    expect(result.status).toBe("stopped");
    expect(planner.next).not.toHaveBeenCalled();
  });
});
