export type AgenticHubExecutionResult = {
  status: "succeeded" | "failed" | "cancelled" | "blocked";
  planId: string;
  results: Array<{
    taskId: string;
    status: string;
    completion?: { result?: string; status?: string };
    error?: string;
  }>;
  blockedTaskIds: string[];
};
export function executeAgenticHubPlan(params: {
  plan: unknown;
  spawnNative: (
    request: { task: string; label: string; agentId: string; runTimeoutSeconds: number },
    options?: { signal?: AbortSignal },
  ) => Promise<unknown>;
  waitForCompletion: (
    receipt: { runId: string },
    options?: { signal?: AbortSignal },
  ) => Promise<unknown>;
  verifyResult: (completion: unknown, context?: unknown) => Promise<boolean>;
  signal?: AbortSignal;
}): Promise<AgenticHubExecutionResult>;