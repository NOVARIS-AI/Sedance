export type NativeToolInvoker = (
  name: string,
  args: Record<string, unknown>,
  options?: { signal?: AbortSignal },
) => Promise<Record<string, unknown>>;
export function createOpenClawAgenticHubAdapters(params: {
  invokeNativeTool: NativeToolInvoker;
}): {
  spawnNative: (
    request: {
      task: string;
      label: string;
      agentId: string;
      runTimeoutSeconds: number;
    },
    options?: { signal?: AbortSignal },
  ) => Promise<{ status: "accepted"; runId: string }>;
  waitForCompletion: (
    receipt: { runId: string },
    options?: { signal?: AbortSignal },
  ) => Promise<{
    runId: string;
    status: string;
    result: string;
    error?: string;
    schemaError?: string;
  }>;
  verifyResult: (completion: {
    status: string;
    result: string;
    error?: string;
    schemaError?: string;
  }) => Promise<boolean>;
};