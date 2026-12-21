export type AgenticHubGovernance = {
  schemaVersion: 1;
  approvals: Record<string, {
    contentSha256: string;
    enabled: boolean;
    reviewer: string;
    reason: string;
    reviewedAt: string;
  }>;
};
export function readGovernance(file: string): Promise<AgenticHubGovernance>;