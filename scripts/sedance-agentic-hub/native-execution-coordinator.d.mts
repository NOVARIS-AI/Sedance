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
  deliverable?: {
    schemaVersion: 1;
    planId: string;
    status: "verified";
    specialistCount: number;
    specialists: Array<{
      taskId: string;
      agentName: string;
      runtimeAgentId?: string;
      runId?: string;
      sessionKey?: string;
      result: string;
    }>;
    combinedResult: string;
    synthesisPolicy: "source-preserving-no-invented-consensus";
  };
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