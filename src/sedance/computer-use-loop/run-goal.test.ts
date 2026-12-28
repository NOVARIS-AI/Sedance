import { describe, expect, it } from "vitest";
import { runGoal } from "./run-goal.js";
import type { ComputerAction, ExecResult, Observation, PlanStep } from "./types.js";

function screen(id: string, labels: string[]): Observation {
  return { id, elements: labels.map((label, i) => ({ ref: `e${i}`, role: "button", label })) };
}

function scripted(steps: PlanStep[]) {
  let i = 0;
  return {
    async plan() {
      return steps[Math.min(i++, steps.length - 1)]!;
    },
  };
}

describe("runGoal", () => {
  it("acts, verifies the result and finishes", async () => {
    const screens = [screen("a", ["Open"]), screen("b", ["Open", "Menu"])];
    let n = 0;
    const result = await runGoal({
      goal: "open menu",
      perceiver: { observe: async () => screens[Math.min(n++ === 0 ? 0 : 1, 1)]! },
      planner: scripted([
        { action: { kind: "click", ref: "e0" }, expect: { appears: { label: "menu" } } },
        { action: { kind: "done", summary: "menu open" } },
      ]),
      executor: { execute: async (): Promise<ExecResult> => ({ ok: true }) },
    });
    expect(result.status).toBe("done");
    expect(result.history[0]?.outcome).toBe("verified");
  });

  it("re-observes and retries after a stale reference", async () => {
    const seen: (string | undefined)[] = [];
    let calls = 0;
    const result = await runGoal({
      goal: "g",
      perceiver: { observe: async () => screen(`s${calls}`, [`L${calls}`]) },
      planner: {
        async plan({ hint }) {
          seen.push(hint);
          return seen.length < 3
            ? { action: { kind: "click", ref: "e0" } }
            : { action: { kind: "done", summary: "ok" } };
        },
      },
      executor: {
        execute: async (): Promise<ExecResult> =>
          ++calls === 1 ? { ok: false, reason: "stale_ref" } : { ok: true },
      },
    });
    expect(result.status).toBe("done");
    expect(result.history[0]?.outcome).toBe("stale");
    expect(seen[1]).toContain("references changed");
  });

  it("stops when the screen never changes", async () => {
    const result = await runGoal({
      goal: "g",
      perceiver: { observe: async () => screen("same", ["X"]) },
      planner: scripted([{ action: { kind: "click", ref: "e0" } }]),
      executor: { execute: async (): Promise<ExecResult> => ({ ok: true }) },
      maxNoProgress: 2,
    });
    expect(result.status).toBe("failed");
    expect(result.summary).toContain("No visible progress");
  });

  it("blocks sensitive actions unless approved", async () => {
    const executed: ComputerAction[] = [];
    const result = await runGoal({
      goal: "g",
      perceiver: { observe: async () => screen("s", ["Pay"]) },
      planner: scripted([
        { action: { kind: "click", ref: "e0" } },
        { action: { kind: "fail", reason: "gave up" } },
      ]),
      executor: {
        execute: async (action): Promise<ExecResult> => {
          executed.push(action);
          return { ok: true };
        },
      },
      requiresApproval: (action) => action.kind === "click",
      approve: async () => false,
    });
    expect(executed).toHaveLength(0);
    expect(result.history[0]?.outcome).toBe("denied");
  });

  it("honours the step limit", async () => {
    let n = 0;
    const result = await runGoal({
      goal: "g",
      perceiver: { observe: async () => screen(`s${n++}`, [`L${n}`]) },
      planner: scripted([{ action: { kind: "scroll", direction: "down" } }]),
      executor: { execute: async (): Promise<ExecResult> => ({ ok: true }) },
      maxSteps: 3,
    });
    expect(result.status).toBe("step_limit");
    expect(result.history).toHaveLength(3);
  });
});

describe("emergency stop", () => {
  it("does not execute an action that was planned before the stop", async () => {
    const controller = new AbortController();
    let executed = 0;
    const result = await runGoal({
      goal: "g",
      signal: controller.signal,
      perceiver: { observe: async () => ({ id: "o", elements: [] }) },
      planner: {
        plan: async () => {
          controller.abort();
          return { action: { kind: "key", keys: "Return" } };
        },
      },
      executor: {
        execute: async () => {
          executed++;
          return { ok: true };
        },
      },
    });
    expect(result.status).toBe("aborted");
    expect(executed).toBe(0);
  });
});
