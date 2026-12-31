import { createSedanceTaskController, type SedanceTaskController, type SedanceTaskHandle } from "./task-controller.js";
import { evaluatePlatformReadiness, type PlatformReadinessInput } from "../platform-readiness.js";

export type SedanceHostTaskRequest = {
  sessionId: string;
  goal: string;
  readiness: PlatformReadinessInput;
};

export type SedanceHostTaskResult<T> =
  | { status: "completed"; value: T }
  | { status: "stopped"; reason: string }
  | { status: "blocked"; blockers: string[] }
  | { status: "failed"; error: unknown };

export type SedanceHostExecutor<T> = (input: {
  sessionId: string;
  goal: string;
  readiness: PlatformReadinessInput;
  signal: AbortSignal;
  session: SedanceTaskHandle;
}) => Promise<T>;

/**
 * Host-neutral orchestration seam for native Android/desktop shells.
 * Native code owns pairing, permission prompts, screen capture and OS input.
 * This bridge only dispatches after the host reports those gates as satisfied.
 */
export function createSedanceHostBridge(options: {
  controller?: ReturnType<typeof createSedanceTaskController>;
  execute: SedanceHostExecutor<unknown>;
}) {
  const controller = options.controller ?? createSedanceTaskController();

  async function run(request: SedanceHostTaskRequest): Promise<SedanceHostTaskResult<unknown>> {
    const goal = request.goal.trim();
    if (!goal) return { status: "failed", error: new Error("A task goal is required.") };

    const readiness = evaluatePlatformReadiness(request.readiness);
    if (!readiness.ready) return { status: "blocked", blockers: readiness.blockers };

    let session: SedanceTaskHandle;
    try {
      session = controller.start(request.sessionId);
    } catch (error) {
      return { status: "failed", error };
    }

    session.setState("acting");
    try {
      const value = await options.execute({
        sessionId: session.snapshot.sessionId,
        goal,
        readiness: request.readiness,
        signal: session.signal,
        session,
      });
      if (session.signal.aborted) {
        return { status: "stopped", reason: session.snapshot.stopReason ?? "cancelled" };
      }
      session.finish("completed");
      return { status: "completed", value };
    } catch (error) {
      if (session.signal.aborted) {
        return { status: "stopped", reason: session.snapshot.stopReason ?? "cancelled" };
      }
      session.finish("failed");
      return { status: "failed", error };
    }
  }

  return {
    run,
    stop: (sessionId: string, reason?: string) => controller.stop(sessionId, reason),
    stopAll: (reason?: string) => controller.stopAll(reason),
    active: () => controller.active(),
    controller,
  };
}

export type SedanceTaskController = ReturnType<typeof createSedanceTaskController>;
