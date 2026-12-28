import { createLlmPlanner, type LlmComplete } from "./llm-planner.js";
import { createOverlayAnnotator, type OverlaySink } from "./overlay.js";
import { runGoal } from "./run-goal.js";
import { createKillSwitch, isSensitiveAction, withReviewPause, type KillSwitch } from "./safety.js";
import type {
  ApprovalGate,
  Executor,
  Observation,
  Perceiver,
  PlanStep,
  RunResult,
} from "./types.js";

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
  /** Progress notification for each planned step. */
  beforeStep?: (step: PlanStep, observation: Observation) => void | Promise<void>;
  holdIfPaused?: () => Promise<boolean>;
}): Promise<RunResult> {
  const kill = options.killSwitch ?? createKillSwitch();
  const overlay = options.overlay ? createOverlayAnnotator(options.overlay) : undefined;
  const approve = options.approve
    ? withReviewPause(options.approve, {
        pauseMs: options.reviewPauseMs ?? 3000,
        signal: kill.signal,
      })
    : undefined;
  const result = await runGoal({
    goal: options.goal,
    perceiver: options.perceiver,
    executor: options.executor,
    planner: createLlmPlanner({ complete: options.complete }),
    requiresApproval: isSensitiveAction,
    approve,
    maxSteps: options.maxSteps,
    signal: kill.signal,
    holdIfPaused: options.holdIfPaused,
    onPlan: async (step, observation) => {
      await options.beforeStep?.(step, observation);
      if (kill.signal.aborted) {
        return;
      }
      await overlay?.pointAt(step.action, observation);
    },
  });
  await overlay?.clear();
  return result;
}
