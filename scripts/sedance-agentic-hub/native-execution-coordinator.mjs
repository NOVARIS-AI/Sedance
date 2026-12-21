import { getReadyAgenticHubTasks, transitionAgenticHubTask } from "./native-dispatch.mjs";
import { aggregateAgenticHubResults } from "./native-result-aggregation.mjs";

/**
 * Run a validated plan through host-provided OpenClaw native tool adapters.
 * spawnNative must call the already-authorized sessions_spawn tool; waitForCompletion
 * must use the existing child-run lifecycle. This module never calls internals directly.
 */
export async function executeAgenticHubPlan(params) {
  const { plan, spawnNative, waitForCompletion, verifyResult, signal } = params;
  if (typeof spawnNative !== "function" || typeof waitForCompletion !== "function" || typeof verifyResult !== "function") {
    throw new TypeError("Native spawn, completion wait and result verification adapters are required");
  }
  if (!plan || plan.schemaVersion !== 1 || !Array.isArray(plan.tasks)) {
    throw new TypeError("Invalid Agentic Hub plan");
  }
  const receipts = [];
  let active = 0;
  while (true) {
    if (signal?.aborted) {
      return { status: "cancelled", planId: plan.planId, results: receipts, blockedTaskIds: plan.tasks.filter((task) => task.status === "pending").map((task) => task.id) };
    }
    const ready = getReadyAgenticHubTasks(plan, active);
    if (ready.length === 0) break;
    const batch = await Promise.all(ready.map(async ({ taskId, spawn }) => {
      const task = plan.tasks.find((item) => item.id === taskId);
      transitionAgenticHubTask(plan, taskId, "started");
      active++;
      try {
        if (signal?.aborted) throw signal.reason ?? new Error("Agentic Hub execution cancelled");
        const receipt = await spawnNative(spawn, { taskId, signal });
        if (!receipt || (receipt.status !== "accepted" && receipt.status !== "ok")) {
          throw new Error("Native sessions_spawn did not accept task " + taskId);
        }
        const completion = await waitForCompletion(receipt, { taskId, signal });
        if (signal?.aborted) throw signal.reason ?? new Error("Agentic Hub execution cancelled");
        const verified = await verifyResult(completion, { taskId, task, receipt });
        if (verified !== true) throw new Error("Result verification failed for task " + taskId);
        transitionAgenticHubTask(plan, taskId, "succeeded");
        const result = { taskId, status: "succeeded", receipt, completion };
        receipts.push(result);
        return result;
      } catch (error) {
        const cancelled = signal?.aborted === true;
        transitionAgenticHubTask(plan, taskId, cancelled ? "cancelled" : "failed");
        const result = { taskId, status: cancelled ? "cancelled" : "failed", error: error instanceof Error ? error.message : String(error) };
        receipts.push(result);
        return result;
      } finally {
        active--;
      }
    }));
    if (batch.some((item) => item.status === "failed")) {
      return { status: "failed", planId: plan.planId, results: receipts, blockedTaskIds: plan.tasks.filter((task) => task.status === "pending").map((task) => task.id) };
    }
    if (batch.some((item) => item.status === "cancelled") || signal?.aborted) {
      return { status: "cancelled", planId: plan.planId, results: receipts, blockedTaskIds: plan.tasks.filter((task) => task.status === "pending").map((task) => task.id) };
    }
  }
  const pending = plan.tasks.filter((task) => task.status === "pending");
  if (pending.length) {
    return { status: "blocked", planId: plan.planId, results: receipts, blockedTaskIds: pending.map((task) => task.id) };
  }
  const execution = { status: "succeeded", planId: plan.planId, results: receipts, blockedTaskIds: [] };
  return { ...execution, deliverable: aggregateAgenticHubResults(plan, execution) };
}
