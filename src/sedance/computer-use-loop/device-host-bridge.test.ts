import { describe, expect, it, vi } from "vitest";
import { createSedanceDeviceHostBridge } from "./device-host-bridge.js";
import type { SedanceDeviceTarget } from "./device-session.js";

const readyDesktop = {
  platform: "desktop" as const,
  appInstalled: true,
  hostConnected: true,
  userConsented: true,
  screenAccessGranted: true,
  controlAccessGranted: true,
  selectedWindow: "window-1",
};

describe("Sedance device host bridge", () => {
  it("does not resolve or dispatch a device when host readiness is blocked", async () => {
    const resolveTarget = vi.fn();
    const bridge = createSedanceDeviceHostBridge({
      resolveTarget,
      complete: vi.fn(),
    });
    const result = await bridge.run({
      sessionId: "blocked-session",
      goal: "Inspect the current window",
      readiness: { ...readyDesktop, controlAccessGranted: false },
    });
    expect(result).toEqual({
      status: "blocked",
      blockers: ["control-access-required"],
    });
    expect(resolveTarget).not.toHaveBeenCalled();
  });

  it("rejects a resolved transport that does not match the approved platform", async () => {
    const bridge = createSedanceDeviceHostBridge({
      resolveTarget: vi.fn().mockReturnValue({
        kind: "android",
        invoke: vi.fn(),
      }),
      complete: vi.fn(),
    });
    const result = await bridge.run({
      sessionId: "mismatched-session",
      goal: "Inspect the current window",
      readiness: readyDesktop,
    });
    expect(result.status).toBe("failed");
    if (result.status === "failed") {
      expect(String(result.error)).toContain("does not match the approved platform");
    }
    expect(bridge.active()).toHaveLength(0);
  });

  it("passes the validated host context and abort signal to the transport resolver", async () => {
    const resolveTarget = vi.fn().mockImplementation(() => {
      throw new Error("transport unavailable");
    });
    const bridge = createSedanceDeviceHostBridge({
      resolveTarget,
      complete: vi.fn(),
    });
    await bridge.run({
      sessionId: "resolver-session",
      goal: "Inspect the current window",
      readiness: readyDesktop,
    });
    expect(resolveTarget).toHaveBeenCalledOnce();
    expect(resolveTarget).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: "resolver-session",
        goal: "Inspect the current window",
        readiness: readyDesktop,
        signal: expect.any(AbortSignal),
      }),
    );
  });

  it("does not dispatch a target that resolves after the task is stopped", async () => {
    let finishResolve!: (target: SedanceDeviceTarget) => void;
    const act = vi.fn();
    const resolveTarget = vi.fn(
      () =>
        new Promise<SedanceDeviceTarget>((resolve) => {
          finishResolve = resolve;
        }),
    );
    const bridge = createSedanceDeviceHostBridge({
      resolveTarget,
      complete: vi.fn(),
    });

    const running = bridge.run({
      sessionId: "late-resolve-session",
      goal: "Inspect the current window",
      readiness: readyDesktop,
    });
    await Promise.resolve();
    bridge.stop("late-resolve-session", "user-stop");
    finishResolve({ kind: "desktop", windowRef: "window-1", act });
    const result = await running;

    expect(result.status).toBe("stopped");
    expect(act).not.toHaveBeenCalled();
    expect(bridge.active()).toHaveLength(0);
  });
});
