const MAX_RESULT_CHARS = 12000;
const MAX_TOTAL_CHARS = 48000;

function boundedText(value, label, max) {
  if (typeof value !== "string" || !value.trim()) {
    throw new TypeError(label + " must be a non-empty string");
  }
  const text = value.trim();
  if (text.length > max) throw new RangeError(label + " exceeds " + max + " characters");
  return text;
}

/**
 * Build a provenance-preserving deliverable from verified native worker results.
 * This is deliberately deterministic: it does not invent a consensus summary.
 */
export function aggregateAgenticHubResults(plan, execution) {
  if (!plan || plan.schemaVersion !== 1 || !Array.isArray(plan.tasks)) {
    throw new TypeError("A valid Agentic Hub plan is required");
  }
  if (!execution || execution.status !== "succeeded" || !Array.isArray(execution.results)) {
    throw new Error("Only a fully successful execution can be aggregated");
  }
  const byId = new Map();
  for (const item of execution.results) {
    if (!item || typeof item.taskId !== "string" || byId.has(item.taskId)) {
      throw new Error("Execution results contain an invalid or duplicate task id");
    }
    if (item.status !== "succeeded") throw new Error("Unverified task result cannot be aggregated");
    const completion = item.completion;
    const result = boundedText(completion?.result, "Worker result", MAX_RESULT_CHARS);
    byId.set(item.taskId, {
      taskId: item.taskId,
      agentName: plan.tasks.find((task) => task.id === item.taskId)?.agentName ?? "Specialist",
      runtimeAgentId: plan.tasks.find((task) => task.id === item.taskId)?.runtimeAgentId,
      runId: item.receipt?.runId,
      sessionKey: completion?.sessionKey,
      result,
    });
  }
  if (byId.size !== plan.tasks.length || plan.tasks.some((task) => !byId.has(task.id))) {
    throw new Error("Every planned task must have one verified result");
  }
  let total = 0;
  const specialists = plan.tasks.map((task) => {
    const item = byId.get(task.id);
    total += item.result.length;
    if (total > MAX_TOTAL_CHARS) throw new RangeError("Combined specialist output exceeds the total size limit");
    return item;
  });
  const sections = specialists.map((item, index) =>
    [
      "## " + (index + 1) + ". " + item.agentName + " — " + item.taskId,
      "Native agent: " + item.runtimeAgentId,
      ...(item.runId ? ["Run: " + item.runId] : []),
      "",
      item.result,
    ].join("\n"),
  );
  return {
    schemaVersion: 1,
    planId: plan.planId,
    status: "verified",
    specialistCount: specialists.length,
    specialists,
    combinedResult: sections.join("\n\n---\n\n"),
    synthesisPolicy: "source-preserving-no-invented-consensus",
  };
}
