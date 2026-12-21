/**
 * Bridge SEDANCE's plan coordinator to the existing authorized OpenClaw tool dispatcher.
 *
 * The host supplies invokeNativeTool from its current gateway/tool execution scope.
 * It must dispatch through the registered native tools (never call spawn internals).
 * The callback returns the structured "details" payload from the native tool result.
 */
function record(value, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError(label + " must be an object");
  }
  return value;
}

export function createOpenClawAgenticHubAdapters({ invokeNativeTool }) {
  if (typeof invokeNativeTool !== "function") {
    throw new TypeError("An authorized native tool dispatcher is required");
  }

  return {
    async spawnNative(request, { signal } = {}) {
      if (signal?.aborted) throw signal.reason ?? new Error("Agentic Hub cancelled");
      const details = record(await invokeNativeTool("sessions_spawn", {
        task: request.task,
        label: request.label,
        runtime: "subagent",
        agentId: request.agentId,
        mode: "run",
        runTimeoutSeconds: request.runTimeoutSeconds,
        expectsCompletionMessage: false,
        sandbox: "require",
        context: "isolated",
        lightContext: true,
        collect: true,
      }, { signal }), "sessions_spawn details");
      if (details.status !== "accepted" || typeof details.runId !== "string" || !details.runId.trim()) {
        throw new Error(typeof details.error === "string" ? details.error : "sessions_spawn did not return an accepted runId");
      }
      return { status: "accepted", runId: details.runId };
    },

    async waitForCompletion(receipt, { signal } = {}) {
      if (signal?.aborted) {
        await invokeNativeTool("subagents", { action: "cancel", runId: receipt.runId });
        throw signal.reason ?? new Error("Agentic Hub cancelled");
      }
      let details;
      try {
        details = record(await invokeNativeTool("agents_wait", {
          ids: [receipt.runId],
          awaitResults: true,
          timeoutSeconds: 300,
        }, { signal }), "agents_wait details");
      } catch (error) {
        if (signal?.aborted) {
          // Use the same authorized parent-session tool scope to stop the child.
          // Do not forward the aborted signal to the cancellation request.
          await invokeNativeTool("subagents", { action: "cancel", runId: receipt.runId });
          throw signal.reason ?? error;
        }
        throw error;
      }
      const completion = Array.isArray(details.completed)
        ? details.completed.find((item) => item?.runId === receipt.runId)
        : undefined;
      if (!completion) {
        const error = Array.isArray(details.errors) ? details.errors[0] : undefined;
        throw new Error(error ? "agents_wait " + error.error + ": " + error.runId : "agents_wait returned no completed result");
      }
      return completion;
    },

    async verifyResult(completion) {
      return completion.status === "done" &&
        typeof completion.result === "string" &&
        completion.result.trim().length > 0 &&
        !completion.error &&
        !completion.schemaError;
    },
  };
}
