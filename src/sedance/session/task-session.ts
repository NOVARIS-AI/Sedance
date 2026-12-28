import { createKillSwitch, type KillSwitch, type RunResult } from "../computer-use-loop/index.js";

export type SessionState = "idle" | "running" | "paused" | "stopped" | "finished";

export type SessionRun = (input: {
  goal: string;
  killSwitch: KillSwitch;
  holdIfPaused: () => Promise<boolean>;
}) => Promise<RunResult>;

/** Pause, resume, stop and redirect for one running task. */
export function createTaskSession(
  run: SessionRun,
  onState?: (state: SessionState, goal: string) => void,
) {
  let state: SessionState = "idle";
  let goal = "";
  let nextGoal: string | undefined;
  let kill: KillSwitch | undefined;
  let release: (() => void) | undefined;

  const set = (next: SessionState) => {
    state = next;
    onState?.(next, goal);
  };
  const unblock = () => {
    release?.();
    release = undefined;
  };
  const holdIfPaused = async () => {
    if (state !== "paused") {
      return false;
    }
    await new Promise<void>((resolve) => {
      release = resolve;
    });
    return true;
  };
  const halt = (reason: string) => {
    kill?.stop(reason);
    unblock();
  };

  return {
    get state() {
      return state;
    },
    async start(initialGoal: string): Promise<RunResult> {
      if (state === "running" || state === "paused") {
        throw new Error("a task is already running");
      }
      goal = initialGoal;
      for (;;) {
        kill = createKillSwitch();
        set("running");
        const result = await run({ goal, killSwitch: kill, holdIfPaused });
        if (nextGoal !== undefined) {
          goal = nextGoal;
          nextGoal = undefined;
          continue;
        }
        set(kill.stopped ? "stopped" : "finished");
        return result;
      }
    },
    pause() {
      if (state === "running") {
        set("paused");
      }
    },
    resume() {
      if (state === "paused") {
        set("running");
        unblock();
      }
    },
    stop() {
      if (state === "running" || state === "paused") {
        nextGoal = undefined;
        halt("user-stop");
      }
    },
    redirect(newGoal: string) {
      if (state === "running" || state === "paused") {
        nextGoal = newGoal;
        halt("redirect");
      }
    },
  };
}
