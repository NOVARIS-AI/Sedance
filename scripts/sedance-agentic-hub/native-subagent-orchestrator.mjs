import { isEntryApproved } from "./catalog-governance.mjs";

const MAX_PARALLEL = 8;
const MAX_TASKS = 64;
const MAX_PROMPT_CHARS = 8_000;
const MAX_RESULT_CHARS = 24_000;
const TOOL_NAME = /^[a-z][a-z0-9_.:-]{0,79}$/;
const FORBIDDEN_TOOLS = new Set([
  "exec", "shell", "terminal", "secrets", "credentials", "computer",
  "browser", "mobile", "device", "filesystem_write", "file_write",
]);

function validatePlan(plan, governance) {
  if (!plan || !Array.isArray(plan.tasks) || plan.tasks.length < 1 || plan.tasks.length > MAX_TASKS) {
    throw new TypeError("Agentic Hub plan must contain 1–64 tasks");
  }
  const ids = new Set();
  for (const task of plan.tasks) {
    if (!task || typeof task.id !== "string" || !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(task.id) || ids.has(task.id)) {
      throw new TypeError("Task IDs must be unique lowercase identifiers");
    }
    ids.add(task.id);
    if (typeof task.prompt !== "string" || !task.prompt.trim() || task.prompt.length > MAX_PROMPT_CHARS) {
      throw new TypeError("Each task needs a non-empty prompt of at most 8000 characters");
    }
    if (!task.entry || !isEntryApproved(task.entry, governance)) {
      throw new Error("Agent definition is not approved for its current content hash: " + task.id);
    }
    if (!Array.isArray(task.allowedTools) || task.allowedTools.length < 1 || task.allowedTools.length > 12) {
      throw new TypeError("Each task needs 1–12 explicit host-approved tools");
    }
    for (const tool of task.allowedTools) {
      if (typeof tool !== "string" || !TOOL_NAME.test(tool) || FORBIDDEN_TOOLS.has(tool.toLowerCase())) {
        throw new Error("Tool is not permitted by the Agentic Hub safety policy: " + String(tool));
      }
    }
    if (task.dependsOn !== undefined && (!Array.isArray(task.dependsOn) || task.dependsOn.some((id) => typeof id !== "string"))) {
      throw new TypeError("dependsOn must be an array of task IDs");
    }
  }
  for (const task of plan.tasks) {
    for (const dependency of task.dependsOn ?? []) {
      if (!ids.has(dependency) || dependency === task.id) {
        throw new Error("Unknown or self-referential dependency for task " + task.id);
      }
    }
  }
  const visiting = new Set();
  const visited = new Set();
  const byId = new Map(plan.tasks.map((task) => [task.id, task]));
  function visit(id) {
    if (visiting.has(id)) throw new Error("Agentic Hub task graph contains a cycle");
    if (visited.has(id)) return;
    visiting.add(id);
    for (const dep of byId.get(id).dependsOn ?? []) visit(dep);
    visiting.delete(id);
    visited.add(id);
  }
  for (const id of ids) visit(id);
  return byId;
}

function safeResult(value) {
  const text = typeof value === "string" ? value : JSON.stringify(value ?? "");
  return text.length > MAX_RESULT_CHARS ? text.slice(0, MAX_RESULT_CHARS) : text;
}

/**
 * Bounded DAG executor. The host supplies executeAgent using OpenClaw's native
 * sessions_spawn + agents_wait lifecycle; this module never launches processes,
 * evaluates imported Markdown, or grants tools from catalog metadata.
 */
export async function runAgenticHubPlan(options) {
  const { plan, governance, executeAgent, verifyResult, signal } = options ?? {};
  if (typeof executeAgent !== "function" || typeof verifyResult !== "function") {
    throw new TypeError("Native executeAgent and verifyResult adapters are required");
  }
  const byId = validatePlan(plan, governance);
  const maxParallel = Math.max(1, Math.min(MAX_PARALLEL, Math.floor(options.maxParallel ?? 3)));
  const states = new Map([...byId.keys()].map((id) => [id, { status: "pending" }]));
  const results = new Map();
  const events = [];
  const record = (type, taskId, detail) => events.push({ type, taskId, at: Date.now(), ...(detail ? { detail } : {}) });
  let stopped = false;

  const execute = async (task) => {
    if (signal?.aborted) throw signal.reason ?? new Error("Agentic Hub run cancelled");
    const context = {};
    for (const dep of task.dependsOn ?? []) context[dep] = results.get(dep);
    states.set(task.id, { status: "running" });
    record("task_started", task.id);
    try {
      const execution = await executeAgent({
        taskId: task.id,
        approvedAgentId: task.entry.id,
        approvedContentSha256: task.entry.contentSha256,
        prompt: task.prompt,
        allowedTools: [...new Set(task.allowedTools)],
        dependencyResults: context,
        signal,
      });
      if (!execution || execution.status !== "completed") {
        throw new Error("Native sub-agent did not return a completed result");
      }
      const output = safeResult(execution.result);
      if (!output.trim()) throw new Error("Sub-agent returned an empty result");
      const verification = await verifyResult({ task, result: output, dependencyResults: context, signal });
      if (!verification || verification.ok !== true) {
        throw new Error("Result verification failed" + (verification?.reason ? ": " + verification.reason : ""));
      }
      const verified = { result: output, verification: verification.summary ?? "Verified", runId: execution.runId };
      results.set(task.id, verified);
      states.set(task.id, { status: "succeeded", runId: execution.runId });
      record("task_succeeded", task.id);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      states.set(task.id, { status: "failed", error: message });
      record("task_failed", task.id, message.slice(0, 500));
      throw error;
    }
  };

  const workers = Array.from({ length: Math.min(maxParallel, byId.size) }, async () => {
    while (!stopped && !signal?.aborted) {
      const pending = [...byId.values()].filter((task) => states.get(task.id).status === "pending");
      const ready = pending.find((task) => (task.dependsOn ?? []).every((dep) => states.get(dep).status === "succeeded"));
      if (!ready) {
        for (const task of pending) {
          if ((task.dependsOn ?? []).some((dep) => ["failed", "blocked"].includes(states.get(dep).status))) {
            states.set(task.id, { status: "blocked", reason: "A dependency did not succeed" });
            record("task_blocked", task.id);
          }
        }
        return;
      }
      try {
        await execute(ready);
      } catch {
        // Independent branches continue; dependent branches are blocked above.
      }
    }
  });

  await Promise.all(workers);
  if (signal?.aborted) {
    for (const [id, state] of states) if (state.status === "pending") states.set(id, { status: "cancelled" });
  }
  const snapshot = Object.fromEntries([...states].map(([id, state]) => [id, state]));
  const succeeded = [...states.values()].filter((state) => state.status === "succeeded").length;
  const failed = [...states.values()].filter((state) => state.status === "failed").length;
  const blocked = [...states.values()].filter((state) => state.status === "blocked").length;
  const cancelled = [...states.values()].filter((state) => state.status === "cancelled").length;
  return {
    status: failed || blocked || cancelled ? (succeeded ? "partial" : "failed") : "succeeded",
    counts: { total: states.size, succeeded, failed, blocked, cancelled },
    tasks: snapshot,
    results: Object.fromEntries(results),
    events,
  };
}
