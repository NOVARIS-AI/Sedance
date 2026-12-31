import { describe, expect, it, vi } from "vitest";
import { createSedanceDeviceHostBridge } from "./device-host-bridge.js";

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

  it("passes the validated host context to the transport resolver", async () => {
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
    expect(resolveTarget).toHaveBeenCalledWith({
      sessionId: "resolver-session",
      goal: "Inspect the current window",
      readiness: readyDesktop,
    });
  });
});
