export type TaskState =
  | "queued"
  | "running"
  | "waiting_approval"
  | "paused"
  | "succeeded"
  | "failed"
  | "cancelled";

export type TaskEventType =
  | "created"
  | "claimed"
  | "lease_renewed"
  | "lease_reclaimed"
  | "approval_requested"
  | "approval_resolved"
  | "paused"
  | "resumed"
  | "completed"
  | "failed"
  | "cancelled";

export interface TaskLease {
  workerId: string;
  token: string;
  expiresAt: number;
}

export interface TaskApproval {
  requestedBy: string;
  reason: string;
  requestedAt: number;
  expiresAt?: number;
  decision?: "approved" | "rejected";
  decidedBy?: string;
  decidedAt?: number;
}

export interface TaskRun {
  id: string;
  ownerId: string;
  agentId: string;
  idempotencyKey: string;
  state: TaskState;
  version: number;
  createdAt: number;
  updatedAt: number;
  lease?: TaskLease;
  approval?: TaskApproval;
  result?: unknown;
  error?: { code: string; message: string };
}

export interface TaskEvent {
  id: string;
  runId: string;
  type: TaskEventType;
  at: number;
  actorId: string;
  metadata?: Record<string, string | number | boolean | null>;
}

export interface TaskMutation {
  runId: string;
  expectedVersion: number;
  expectedStates: readonly TaskState[];
  /**
   * Optional fencing condition. A durable store MUST check this condition in
   * the same atomic transaction as the version/state compare-and-set.
   */
  expectedLease?: {
    token: string;
    validAt?: number;
    expiredAt?: number;
  };
  patch: Partial<Omit<TaskRun, "id" | "ownerId" | "agentId" | "idempotencyKey" | "createdAt">>;
  event: TaskEvent;
}

export interface TaskStore {
  createIfAbsent(run: TaskRun, event: TaskEvent): Promise<{ run: TaskRun; created: boolean }>;
  get(runId: string): Promise<TaskRun | undefined>;
  /**
   * Must atomically check expectedVersion, expectedStates and expectedLease,
   * apply the patch, and append the event. Never append an event on a failed CAS.
   */
  transition(mutation: TaskMutation): Promise<TaskRun | undefined>;
  listEvents(runId: string): Promise<TaskEvent[]>;
}

export type SkillProposalState =
  | "proposed"
  | "in_review"
  | "tested"
  | "approved"
  | "active"
  | "rejected"
  | "revoked";

export interface SkillTestResult {
  passed: boolean;
  suite: string;
  summary: string;
  completedAt: number;
}

export interface SkillProposal {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  sourceRunId: string;
  version: number;
  state: SkillProposalState;
  permissions: string[];
  contentDigest: string;
  tests?: SkillTestResult;
  reviewerId?: string;
  reviewNote?: string;
  createdAt: number;
  updatedAt: number;
}

export interface SkillStore {
  create(proposal: SkillProposal): Promise<void>;
  get(id: string): Promise<SkillProposal | undefined>;
  transition(
    id: string,
    expectedVersion: number,
    expectedStates: readonly SkillProposalState[],
    patch: Partial<Omit<SkillProposal, "id" | "ownerId" | "createdAt">>,
  ): Promise<SkillProposal | undefined>;
}

export interface ExecutionMount {
  sourceRef: string;
  target: string;
  readOnly: boolean;
}

export interface ExecutionSpec {
  runId: string;
  /** Command submitted to OpenClaw's existing exec tool and approval pipeline. */
  command: string;
  workdir?: string;
  ownerId: string;
  agentId: string;
  image: string;
  mounts: readonly ExecutionMount[];
  environment: Readonly<Record<string, string>>;
  credentialRefs: readonly string[];
  network: { mode: "none" } | { mode: "allowlist"; hosts: readonly string[] };
  limits: {
    timeoutMs: number;
    memoryMb: number;
    cpuShares: number;
    pids: number;
  };
}

export type ExecutionEvent =
  | { type: "started"; at: number }
  | { type: "stdout" | "stderr"; at: number; chunk: string }
  | { type: "progress"; at: number; message: string }
  | { type: "finished"; at: number; exitCode: number };

export interface ExecutionHandle {
  id: string;
  events: AsyncIterable<ExecutionEvent>;
  result: Promise<{ exitCode: number }>;
}

export interface ExecutionDriver {
  readonly id: string;
  start(spec: ExecutionSpec, signal?: AbortSignal): Promise<ExecutionHandle>;
  cancel(handleId: string, reason: string): Promise<void>;
}
