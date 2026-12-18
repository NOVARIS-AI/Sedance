import { createLlmPlanner, type LlmComplete } from "./llm-planner.js";
import { createOverlayAnnotator, type OverlaySink } from "./overlay.js";
import { createKillSwitch, isSensitiveAction, withReviewPause, type KillSwitch } from "./safety.js";
import { runGoal } from "./run-goal.js";
import type { ApprovalGate, Executor, Perceiver, RunResult } from "./types.js";

export async function runComputerGoal(options: {
  goal: string;
  perceiver: Perceiver;
  executor: Executor;
  complete: LlmComplete;
  approve?: ApprovalGate;
  reviewPauseMs?: number;
  overlay?: OverlaySink;
  killSwitch?: KillSwitch;
  maxSteps?: number;
  signal?: AbortSignal;
}): Promise<RunResult> {
  const kill = options.killSwitch ?? createKillSwitch();
  if (options.signal?.aborted) {
    kill.stop("external-abort");
  } else {
    options.signal?.addEventListener("abort", () => kill.stop("external-abort"), { once: true });
  }
  const overlay = options.overlay ? createOverlayAnnotator(options.overlay) : undefined;
  const approve = options.approve
    ? withReviewPause(options.approve, { pauseMs: options.reviewPauseMs ?? 3000, signal: kill.signal })
    : undefined;
  try {
    return await runGoal({
      goal: options.goal,
      perceiver: options.perceiver,
      executor: options.executor,
      planner: createLlmPlanner({ complete: options.complete }),
      requiresApproval: isSensitiveAction,
      approve,
      maxSteps: options.maxSteps,
      signal: kill.signal,
      onPlan: async (step, observation) => {
        await overlay?.pointAt(step.action, observation);
      },
    });
  } finally {
    await overlay?.clear();
  }
}
