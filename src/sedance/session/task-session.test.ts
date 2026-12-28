import { describe, expect, it } from "vitest";
import { runGoal, type Planner } from "../computer-use-loop/index.js";
import { createTaskSession } from "./task-session.js";

const tick = () =>
  new Promise((resolve) => {
    setTimeout(resolve, 5);
  });

function harness(planner: Planner) {
  const executed: string[] = [];
  let screen = 0;
  const session = createTaskSession(({ goal, killSwitch, holdIfPaused }) =>
    runGoal({
      goal,
      planner,
      holdIfPaused,
      signal: killSwitch.signal,
      perceiver: {
        observe: async () => ({ id: `o${++screen}`, elements: [], summary: String(screen) }),
      },
      executor: {
        execute: async () => {
          executed.push(goal);
          return { ok: true };
        },
      },
    }),
  );
  return { session, executed };
}

describe("task session", () => {
  it("holds while paused and discards the stale plan", async () => {
    let plans = 0;
    const seen: string[] = [];
    const { session, executed } = harness({
      plan: async ({ observation }) => {
        seen.push(observation.id);
        if (++plans === 1) {
          session.pause();
          return { action: { kind: "key", keys: "Return" } };
        }
        return { action: { kind: "done", summary: "ok" } };
      },
    });
    const running = session.start("a");
    await tick();
    expect(session.state).toBe("paused");
    session.resume();
    expect((await running).status).toBe("done");
    expect(executed).toEqual([]);
    expect(seen).toEqual(["o1", "o2"]);
  });

  it("stops a paused task without acting", async () => {
    const { session, executed } = harness({
      plan: async () => {
        session.pause();
        return { action: { kind: "key", keys: "Return" } };
      },
    });
    const running = session.start("a");
    await tick();
    session.stop();
    expect((await running).status).toBe("aborted");
    expect(executed).toEqual([]);
    expect(session.state).toBe("stopped");
  });

  it("redirects to a new goal", async () => {
    const { session, executed } = harness({
      plan: async ({ goal }) => {
        if (goal === "old") {
          session.redirect("new");
          return { action: { kind: "key", keys: "Return" } };
        }
        return { action: { kind: "done", summary: goal } };
      },
    });
    expect((await session.start("old")).summary).toBe("new");
    expect(executed).toEqual([]);
  });
});
