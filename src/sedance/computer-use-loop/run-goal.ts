import type { HistoryEntry, Observation, PlanStep, RunOptions, RunResult } from "./types.js";
import { fingerprint, verifyExpectation } from "./verify.js";

const DEFAULT_MAX_STEPS = 40;
const DEFAULT_MAX_STALE_RETRIES = 3;
const DEFAULT_MAX_NO_PROGRESS = 3;

export async function runGoal(options: RunOptions): Promise<RunResult> {
  const maxSteps = options.maxSteps ?? DEFAULT_MAX_STEPS;
  const maxStale = options.maxStaleRetries ?? DEFAULT_MAX_STALE_RETRIES;
  const maxNoProgress = options.maxNoProgress ?? DEFAULT_MAX_NO_PROGRESS;
  const history: HistoryEntry[] = [];
  if (options.signal?.aborted) {
    return { status: "aborted", summary: "Aborted before observation.", history };
  }
  let observation: Observation = await options.perceiver.observe(options.signal);
  let staleRetries = 0;
  let noProgress = 0;
  let hint: string | undefined;

  for (let step = 1; step <= maxSteps; step++) {
    if (options.signal?.aborted) {
      return { status: "aborted", summary: "Aborted before completion.", history };
    }
    const planned: PlanStep = await options.planner.plan({
      goal: options.goal,
      observation,
      history,
      hint,
    });
    hint = undefined;
    const { action } = planned;
    await options.onPlan?.(planned, observation);

    if (action.kind === "done") {
      return { status: "done", summary: action.summary, history };
    }
    if (action.kind === "fail") {
      return { status: "failed", summary: action.reason, history };
    }

    if (options.requiresApproval?.(action, observation)) {
      const approved = options.approve ? await options.approve(action, observation) : false;
      if (!approved) {
        history.push({ step, action, outcome: "denied" });
        hint = "The last action was not approved. Choose a different approach or finish.";
        continue;
      }
    }

    if (await options.holdIfPaused?.()) {
      observation = await options.perceiver.observe(options.signal);
      hint = "Execution was paused. Re-read the screen before acting.";
      continue;
    }
    // A stop can arrive while planning or approving; never run the planned action after it.
    if (options.signal?.aborted) {
      return { status: "aborted", summary: "Aborted before completion.", history };
    }
    const result = await options.executor.execute(action, observation, options.signal);

    if (!result.ok && result.reason === "stale_ref") {
      history.push({ step, action, outcome: "stale", detail: result.detail });
      staleRetries++;
      if (staleRetries > maxStale) {
        return { status: "failed", summary: "Interface kept changing; element references went stale.", history };
      }
      observation = await options.perceiver.observe(options.signal);
      hint = "Element references changed. Re-read the new observation before acting.";
      continue;
    }
    staleRetries = 0;

    if (!result.ok) {
      history.push({ step, action, outcome: "error", detail: result.detail });
      observation = await options.perceiver.observe(options.signal);
      hint = `The last action failed${result.detail ? `: ${result.detail}` : ""}. Try another approach.`;
      continue;
    }

    const after = await options.perceiver.observe(options.signal);
    const verified = verifyExpectation(observation, after, planned.expect);
    history.push({ step, action, outcome: verified ? "verified" : "unverified" });

    noProgress = fingerprint(observation) === fingerprint(after) ? noProgress + 1 : 0;
    if (noProgress >= maxNoProgress) {
      return { status: "failed", summary: "No visible progress after repeated actions.", history };
    }
    if (!verified) {
      hint = "The last action did not produce the expected result. Re-check the screen and adapt.";
    }
    observation = after;
  }

  return { status: "step_limit", summary: "Step limit reached before the goal was completed.", history };
}
