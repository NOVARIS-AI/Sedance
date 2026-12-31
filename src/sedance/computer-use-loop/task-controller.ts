import { createKillSwitch, type KillSwitch } from "./safety.js";

export type SedanceTaskState =
  | "idle" | "listening" | "planning" | "acting" | "awaiting_approval"
  | "paused" | "completed" | "failed" | "stopped";

export type SedanceTaskSnapshot = {
  sessionId: string;
  state: SedanceTaskState;
  startedAt: number;
  updatedAt: number;
  stopReason?: string;
};

export type SedanceTaskHandle = {
  readonly snapshot: SedanceTaskSnapshot;
  readonly signal: AbortSignal;
  setState(state: Exclude<SedanceTaskState, "idle" | "stopped">): void;
  pause(): void;
  resume(): void;
  stop(reason?: string): void;
  pressEscape(now?: number): void;
  finish(state: "completed" | "failed"): void;
  /** Waits at a safe checkpoint until resumed; returns false when stopped or finished. */
  waitUntilResumed(): Promise<boolean>;
};

export function createSedanceTaskController(options: {
  now?: () => number;
  onChange?: (snapshot: SedanceTaskSnapshot) => void;
} = {}) {
  const now = options.now ?? Date.now;
  const sessions = new Map<string, SedanceTaskHandle>();
  let lastEscape = Number.NEGATIVE_INFINITY;
  const publish = (snapshot: SedanceTaskSnapshot) => options.onChange?.({ ...snapshot });

  function start(sessionId: string): SedanceTaskHandle {
    const id = sessionId.trim();
    if (!id) throw new Error("A non-empty Sedance session ID is required.");
    const existing = sessions.get(id);
    if (existing && !existing.signal.aborted &&
        !["completed", "failed", "stopped"].includes(existing.snapshot.state)) {
      throw new Error("A task is already active for this Sedance session.");
    }
    const kill: KillSwitch = createKillSwitch();
    // Waiters are scoped to this task so resuming one session cannot resume another.
    const resumeWaiters = new Set<(resumed: boolean) => void>();
    const settleResumeWaiters = (resumed: boolean) => {
      for (const settle of [...resumeWaiters]) settle(resumed);
    };
    let snapshot: SedanceTaskSnapshot = {
      sessionId: id, state: "planning", startedAt: now(), updatedAt: now(),
    };
    const update = (state: SedanceTaskState, stopReason?: string) => {
      snapshot = { ...snapshot, state, updatedAt: now(), ...(stopReason ? { stopReason } : {}) };
      publish(snapshot);
    };
    const handle: SedanceTaskHandle = {
      get snapshot() { return { ...snapshot }; },
      signal: kill.signal,
      setState(state) {
        if (kill.stopped || ["completed", "failed", "stopped"].includes(snapshot.state)) return;
        update(state);
      },
      pause() {
        if (!kill.stopped && !["completed", "failed", "stopped"].includes(snapshot.state)) update("paused");
      },
      resume() {
        if (!kill.stopped && snapshot.state === "paused") {
          update("planning");
          settleResumeWaiters(true);
        }
      },
      waitUntilResumed() {
        if (kill.stopped || ["completed", "failed", "stopped"].includes(snapshot.state)) {
          return Promise.resolve(false);
        }
        if (snapshot.state !== "paused") return Promise.resolve(true);
        return new Promise<boolean>((resolve) => {
          const settle = (resumed: boolean) => {
            resumeWaiters.delete(settle);
            kill.signal.removeEventListener("abort", onAbort);
            resolve(resumed);
          };
          const onAbort = () => settle(false);
          resumeWaiters.add(settle);
          kill.signal.addEventListener("abort", onAbort, { once: true });
          // Close the race where resume/stop happens as the waiter is installed.
          if (kill.stopped || ["completed", "failed", "stopped"].includes(snapshot.state)) {
            settle(false);
          } else if (snapshot.state !== "paused") {
            settle(true);
          }
        });
      },
      stop(reason = "user-stop") {
        if (kill.stopped || ["completed", "failed", "stopped"].includes(snapshot.state)) return;
        kill.stop(reason);
        update("stopped", reason);
        settleResumeWaiters(false);
      },
      pressEscape(at = now()) {
        if (kill.stopped || ["completed", "failed", "stopped"].includes(snapshot.state)) return;
        kill.pressEscape(at);
        if (kill.stopped) update("stopped", kill.reason ?? "escape-twice");
      },
      finish(state) {
        if (kill.stopped || ["completed", "failed", "stopped"].includes(snapshot.state)) return;
        update(state);
        settleResumeWaiters(false);
      },
    };
    sessions.set(id, handle);
    publish(snapshot);
    return handle;
  }

  return {
    start,
    stop(sessionId: string, reason?: string): boolean {
      const handle = sessions.get(sessionId);
      if (!handle || handle.signal.aborted) return false;
      handle.stop(reason);
      return true;
    },
    pressEscape(at = now()): number {
      if (at - lastEscape <= 1000) return this.stopAll("double-escape");
      lastEscape = at;
      return 0;
    },
    stopAll(reason = "host-emergency-stop"): number {
      let count = 0;
      for (const handle of sessions.values()) {
        if (!handle.signal.aborted && !["completed", "failed", "stopped"].includes(handle.snapshot.state)) {
          handle.stop(reason);
          count += 1;
        }
      }
      return count;
    },
    get(sessionId: string) { return sessions.get(sessionId)?.snapshot; },
    active() {
      return [...sessions.values()].map((handle) => handle.snapshot)
        .filter((snapshot) => !["completed", "failed", "stopped"].includes(snapshot.state));
    },
  };
}
