import { createAndroidAdapters, type AndroidInvoke } from "./android-adapter.js";
import { createCuaAdapters, type ComputerAct } from "./cua-adapter.js";
import { createLlmPlanner, type LlmComplete } from "./llm-planner.js";
import { createOverlayAnnotator, type OverlaySink } from "./overlay.js";
import { createKillSwitch, isSensitiveAction, type KillSwitch } from "./safety.js";
import { runGoal } from "./run-goal.js";
import type { ApprovalGate, Executor, Perceiver, RunResult } from "./types.js";

export type SedanceDeviceTarget =
  | { kind: "android"; invoke: AndroidInvoke }
  | { kind: "desktop"; act: ComputerAct; windowRef: string };

export type SedanceDeviceAdapters = {
  kind: SedanceDeviceTarget["kind"];
  approvalPolicy: "every-action" | "sensitive-actions";
  maxStepsPerTurn: number;
  perceiver: Perceiver;
  executor: Executor;
};

export function createSedanceDeviceAdapters(target: SedanceDeviceTarget): SedanceDeviceAdapters {
  if (target.kind === "desktop" && !target.windowRef.trim()) {
    throw new Error("A selected desktop window reference is required.");
  }
  const adapters = target.kind === "android"
    ? createAndroidAdapters({ invoke: target.invoke })
    : createCuaAdapters({ act: target.act, windowRef: target.windowRef });
  return {
    kind: target.kind,
    approvalPolicy: target.kind === "android" ? "every-action" : "sensitive-actions",
    maxStepsPerTurn: target.kind === "android" ? 1 : 40,
    perceiver: adapters.perceiver,
    executor: adapters.executor,
  };
}

/**
 * Runs one shared Sedance planning/observation loop against either a paired
 * Android node or a selected desktop window. Android deliberately remains a
 * one-action-per-turn supervised path; desktop may use a bounded multi-step
 * loop, with explicit approval for consequential or unverifiable actions.
 */
export async function runSedanceDeviceGoal(options: {
  target: SedanceDeviceTarget;
  goal: string;
  complete: LlmComplete;
  approve?: ApprovalGate;
  overlay?: OverlaySink;
  killSwitch?: KillSwitch;
  maxSteps?: number;
  signal?: AbortSignal;
  /** Blocks at action boundaries while the owning task is paused. */
  holdIfPaused?: () => Promise<boolean>;
}): Promise<RunResult> {
  const goal = options.goal.trim();
  if (!goal) {
    return { status: "failed", summary: "A non-empty device goal is required.", history: [] };
  }
  const kill = options.killSwitch ?? createKillSwitch();
  const abort = () => kill.stop("external-abort");
  if (options.signal?.aborted) {
    abort();
  } else {
    options.signal?.addEventListener("abort", abort, { once: true });
  }
  const device = createSedanceDeviceAdapters(options.target);
  const overlay = options.overlay ? createOverlayAnnotator(options.overlay) : undefined;
  try {
    return await runGoal({
      goal,
      perceiver: device.perceiver,
      executor: device.executor,
      planner: createLlmPlanner({ complete: options.complete }),
      requiresApproval: (action, observation) =>
        action.kind !== "done" &&
        action.kind !== "fail" &&
        (device.approvalPolicy === "every-action" || isSensitiveAction(action, observation)),
      approve: options.approve,
      maxSteps: device.kind === "android" ? 1 : Math.min(Math.max(options.maxSteps ?? 40, 1), 40),
      signal: kill.signal,
      holdIfPaused: options.holdIfPaused,
      onPlan: async (step, observation) => {
        await overlay?.pointAt(step.action, observation);
      },
    });
  } catch (error) {
    if (kill.signal.aborted) {
      return { status: "aborted", summary: "Device session was interrupted.", history: [] };
    }
    throw error;
  } finally {
    await overlay?.clear();
    options.signal?.removeEventListener("abort", abort);
  }
}
