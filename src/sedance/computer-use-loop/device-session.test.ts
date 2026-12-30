import { describe, expect, it } from "vitest";
import { createSedanceDeviceAdapters, runSedanceDeviceGoal } from "./device-session.js";

describe("unified Sedance device session", () => {
  it("exposes one shared adapter contract with platform-specific approval limits", () => {
    const android = createSedanceDeviceAdapters({ kind: "android", invoke: async () => ({}) });
    const desktop = createSedanceDeviceAdapters({ kind: "desktop", windowRef: "window-1", act: async () => ({}) });
    expect(android).toMatchObject({ kind: "android", approvalPolicy: "every-action", maxStepsPerTurn: 1 });
    expect(desktop).toMatchObject({ kind: "desktop", approvalPolicy: "sensitive-actions", maxStepsPerTurn: 40 });
    expect(typeof android.perceiver.observe).toBe("function");
    expect(typeof desktop.executor.execute).toBe("function");
  });

  it("requires approval and executes at most one Android action in a turn", async () => {
    const calls: string[] = [];
    let plans = 0;
    let approvals = 0;
    const result = await runSedanceDeviceGoal({
      target: {
        kind: "android",
        invoke: async (op) => {
          calls.push(op);
          if (op === "snapshot") return { id: "snapshot-1", nodes: [{ ref: "button-1", role: "button", text: "Open", enabled: true }] };
          return { ok: true };
        },
      },
      goal: "Open the visible item",
      complete: async () => {
        plans += 1;
        return plans === 1
          ? JSON.stringify({ action: { kind: "click", ref: "button-1" } })
          : JSON.stringify({ action: { kind: "done", summary: "Opened" } });
      },
      approve: async () => {
        approvals += 1;
        return true;
      },
    });
    expect(approvals).toBe(1);
    expect(calls).toEqual(["snapshot", "activate", "snapshot"]);
    expect(result.status).toBe("step_limit");
    expect(result.history).toHaveLength(1);
  });

  it("shares the planner loop with desktop and only gates sensitive actions", async () => {
    const calls: Record<string, unknown>[] = [];
    let plans = 0;
    let approvals = 0;
    const result = await runSedanceDeviceGoal({
      target: {
        kind: "desktop",
        windowRef: "window-1",
        act: async (params) => {
          calls.push(params);
          if (params.action === "get_window_state") {
            return { observationId: "obs-" + calls.length, elements: [{ elementRef: "open-1", role: "button", label: "Open" }] };
          }
          return {};
        },
      },
      goal: "Open the item",
      complete: async () => {
        plans += 1;
        return plans === 1
          ? JSON.stringify({ action: { kind: "click", ref: "open-1" } })
          : JSON.stringify({ action: { kind: "done", summary: "Opened" } });
      },
      approve: async () => {
        approvals += 1;
        return true;
      },
    });
    expect(result.status).toBe("done");
    expect(approvals).toBe(0);
    expect(calls.some((call) => call.action === "click" && call.windowRef === "window-1")).toBe(true);
  });


  it("propagates an abort to the Android transport and reports an interrupted session", async () => {
    const controller = new AbortController();
    const calls: string[] = [];
    const result = await runSedanceDeviceGoal({
      target: {
        kind: "android",
        invoke: async (op, _args, signal) => {
          calls.push(op);
          if (op === "snapshot") {
            return { id: "snapshot-abort", nodes: [{ ref: "button-1", role: "button", text: "Open", enabled: true }] };
          }
          expect(signal).toBeDefined();
          controller.abort();
          expect(signal?.aborted).toBe(true);
          return { ok: true };
        },
      },
      goal: "Open the item",
      complete: async () => JSON.stringify({ action: { kind: "click", ref: "button-1" } }),
      approve: async () => true,
      signal: controller.signal,
    });
    expect(calls).toEqual(["snapshot", "activate"]);
    expect(result.status).toBe("aborted");
  });


  it("propagates an abort to the desktop transport", async () => {
    const controller = new AbortController();
    const calls: string[] = [];
    const result = await runSedanceDeviceGoal({
      target: {
        kind: "desktop",
        windowRef: "window-abort",
        act: async (params, signal) => {
          calls.push(String(params.action));
          if (params.action === "get_window_state") {
            return { observationId: "desktop-abort", elements: [{ elementRef: "open-1", role: "button", label: "Open" }] };
          }
          controller.abort();
          expect(signal?.aborted).toBe(true);
          return {};
        },
      },
      goal: "Open the item",
      complete: async () => JSON.stringify({ action: { kind: "click", ref: "open-1" } }),
      signal: controller.signal,
    });
    expect(calls).toEqual(["get_window_state", "click"]);
    expect(result.status).toBe("aborted");
  });


  it("fails closed when Android approval is not supplied", async () => {
    const calls: string[] = [];
    const result = await runSedanceDeviceGoal({
      target: {
        kind: "android",
        invoke: async (op) => {
          calls.push(op);
          return op === "snapshot"
            ? { id: "approval-required", nodes: [{ ref: "b1", role: "button", text: "Open", enabled: true }] }
            : { ok: true };
        },
      },
      goal: "Open the item",
      complete: async () => JSON.stringify({ action: { kind: "click", ref: "b1" } }),
    });
    expect(calls).toEqual(["snapshot"]);
    expect(result.history[0]?.outcome).toBe("denied");
    expect(result.status).toBe("step_limit");
  });

  it("rejects an empty desktop window reference before creating adapters", () => {
    expect(() => createSedanceDeviceAdapters({
      kind: "desktop",
      windowRef: "   ",
      act: async () => ({}),
    })).toThrow("A selected desktop window reference is required.");
  });

  it("does not execute Android actions when approval is declined", async () => {
    const calls: string[] = [];
    const result = await runSedanceDeviceGoal({
      target: { kind: "android", invoke: async (op) => {
        calls.push(op);
        return op === "snapshot" ? { id: "s1", nodes: [{ ref: "b1", role: "button", text: "Open", enabled: true }] } : { ok: true };
      } },
      goal: "Open it",
      complete: async () => JSON.stringify({ action: { kind: "click", ref: "b1" } }),
      approve: async () => false,
    });
    expect(calls).toEqual(["snapshot"]);
    expect(result.history[0]?.outcome).toBe("denied");
  });
});
