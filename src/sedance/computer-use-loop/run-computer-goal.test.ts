import { describe, expect, it } from "vitest";
import { createLlmPlanner, parsePlanStep } from "./llm-planner.js";
import { runComputerGoal } from "./run-computer-goal.js";
import type { Observation } from "./types.js";

const screen = (labels: string[]): Observation => ({
  id: "s",
  elements: labels.map((label, i) => ({ ref: `e${i}`, role: "button", label })),
});

describe("llm planner", () => {
  it("parses fenced JSON and rejects bad actions", () => {
    const ok = parsePlanStep('```json\n{"action":{"kind":"click","ref":"e1"},"expect":{"changed":true}}\n```');
    expect(typeof ok === "string").toBe(false);
    expect(parsePlanStep('{"action":{"kind":"click"}}')).toBe('invalid action "click"');
    expect(parsePlanStep("nope")).toBe("no JSON object found");
  });

  it("retries once then fails safely", async () => {
    let calls = 0;
    const planner = createLlmPlanner({
      complete: async () => {
        calls++;
        return calls === 1 ? "garbage" : '{"action":{"kind":"done","summary":"ok"}}';
      },
    });
    const step = await planner.plan({ goal: "g", observation: screen(["A"]), history: [] });
    expect(step.action.kind).toBe("done");
    const failing = createLlmPlanner({ complete: async () => "garbage" });
    const failed = await failing.plan({ goal: "g", observation: screen(["A"]), history: [] });
    expect(failed.action.kind).toBe("fail");
  });
});

describe("runComputerGoal", () => {
  it("plans with the model, executes, and denies sensitive clicks without an approver", async () => {
    const replies = [
      '{"action":{"kind":"click","ref":"e0"}}',
      '{"action":{"kind":"fail","reason":"blocked"}}',
    ];
    const executed: string[] = [];
    const result = await runComputerGoal({
      goal: "send it",
      perceiver: { observe: async () => screen(["Send"]) },
      executor: {
        execute: async (action) => {
          executed.push(action.kind);
          return { ok: true };
        },
      },
      complete: async () => replies.shift() ?? replies[0]!,
    });
    expect(executed).toHaveLength(0);
    expect(result.history[0]?.outcome).toBe("denied");
    expect(result.status).toBe("failed");
  });

  it("propagates an external abort and does not execute a planned action", async () => {
    const controller = new AbortController();
    controller.abort();
    let executions = 0;
    let observations = 0;
    const result = await runComputerGoal({
      goal: "do not continue",
      signal: controller.signal,
      perceiver: {
        observe: async () => {
          observations++;
          return screen(["Continue"]);
        },
      },
      executor: {
        execute: async () => {
          executions++;
          return { ok: true };
        },
      },
      complete: async () => '{"action":{"kind":"click","ref":"e0"}}',
    });
    expect(result.status).toBe("aborted");
    expect(executions).toBe(0);
    expect(observations).toBe(0);
  });

  it("runs a safe action to completion", async () => {
    let n = 0;
    const replies = [
      '{"action":{"kind":"click","ref":"e0"},"expect":{"appears":{"label":"Done"}}}',
      '{"action":{"kind":"done","summary":"finished"}}',
    ];
    const result = await runComputerGoal({
      goal: "open",
      perceiver: { observe: async () => screen(n++ === 0 ? ["Open"] : ["Open", "Done"]) },
      executor: { execute: async () => ({ ok: true }) },
      complete: async () => replies.shift()!,
    });
    expect(result.status).toBe("done");
    expect(result.history[0]?.outcome).toBe("verified");
  });
});
