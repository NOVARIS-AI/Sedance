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
export type AgenticHubCatalogEntry = {
  id: string;
  kind: "agent" | "skill";
  name: string;
  description: string;
  source: string;
  sourcePath?: string;
  slug?: string;
  contentSha256: string;
  trust: "untrusted";
  reviewRequired: true;
};
export function searchCatalog(
  catalog: unknown,
  query: string,
  options?: { kind?: "agent" | "skill"; source?: string },
): AgenticHubCatalogEntry[];
export function isEntryApproved(entry: unknown, state: AgenticHubGovernance): boolean;
