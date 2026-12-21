export type AgenticHubTaskInput = {
  id: string;
  agentEntryId: string;
  objective: string;
  dependsOn?: string[];
};
export function buildAgenticHubPlan(params: {
  planId: string;
  catalog: unknown;
  governance: unknown;
  agentMappings: Record<string, { runtimeAgentId: string; enabled: boolean }>;
  tasks: AgenticHubTaskInput[];
  maxParallel?: number;
  runTimeoutSeconds?: number;
}): {
  schemaVersion: 1;
  planId: string;
  maxParallel: number;
  runTimeoutSeconds: number;
  tasks: Array<{
    id: string;
    agentEntryId: string;
    runtimeAgentId: string;
    objective: string;
    dependsOn: string[];
    status: string;
  }>;
};