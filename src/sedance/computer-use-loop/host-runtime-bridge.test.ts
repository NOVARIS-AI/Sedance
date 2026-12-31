import { describe, expect, it, vi } from "vitest";
import { createSedanceHostBridge } from "./host-runtime-bridge.js";

const readiness = {
  platform: "desktop" as const,
  appInstalled: true,
  hostConnected: true,
  userConsented: true,
  screenAccessGranted: true,
  controlAccessGranted: true,
  selectedWindow: "window-1",
};

describe("Sedance host runtime bridge", () => {
  it("does not dispatch when host permissions are missing", async () => {
    const execute = vi.fn();
    const bridge = createSedanceHostBridge({ execute });
    const result = await bridge.run({
      sessionId: "blocked", goal: "Open settings",
      readiness: { ...readiness, controlAccessGranted: false },
    });
    expect(result).toEqual({ status: "blocked", blockers: ["control-access-required"] });
    expect(execute).not.toHaveBeenCalled();
  });

  it("dispatches a permitted task and records completion", async () => {
    const execute = vi.fn(async ({ goal }: { goal: string }) => `done: ${goal}`);
    const bridge = createSedanceHostBridge({ execute });
    const result = await bridge.run({ sessionId: "ok", goal: "Open settings", readiness });
    expect(result).toEqual({ status: "completed", value: "done: Open settings" });
    expect(bridge.active()).toHaveLength(0);
  });

  it("propagates cancellation and reports a stopped task", async () => {
    let signal: AbortSignal | undefined;
    let finish!: (value: string) => void;
    const execute = vi.fn(({ signal: taskSignal }: { signal: AbortSignal }) => {
      signal = taskSignal;
      return new Promise<string>((resolve) => { finish = resolve; });
    });
    const bridge = createSedanceHostBridge({ execute });
    const pending = bridge.run({ sessionId: "cancel", goal: "Wait", readiness });
    await Promise.resolve();
    bridge.stop("cancel", "user-stop");
    expect(signal?.aborted).toBe(true);
    finish("late result");
    expect(await pending).toEqual({ status: "stopped", reason: "user-stop" });
  });

  it("rejects blank goals without starting a session", async () => {
    const execute = vi.fn();
    const bridge = createSedanceHostBridge({ execute });
    const result = await bridge.run({ sessionId: "blank", goal: "  ", readiness });
    expect(result.status).toBe("failed");
    expect(execute).not.toHaveBeenCalled();
  });
});
