export type WorkflowRunStatus =
  | "pending"
  | "running"
  | "waiting_approval"
  | "succeeded"
  | "failed"
  | "cancelled";

export type WorkflowStepStatus =
  | "pending"
  | "waiting_approval"
  | "running"
  | "succeeded"
  | "failed"
  | "cancelled";

export interface WorkflowStepDefinition {
  readonly id: string;
  readonly requiresApproval?: boolean;
  readonly idempotent?: boolean;
  readonly maxAttempts?: number;
}

export interface WorkflowStepSnapshot {
  readonly id: string;
  readonly status: WorkflowStepStatus;
  readonly attempt: number;
  readonly maxAttempts: number;
  readonly requiresApproval: boolean;
  readonly idempotent: boolean;
  readonly lastError?: string;
}

export interface WorkflowRunEvent {
  readonly type:
    | "run_started"
    | "step_approval_requested"
    | "step_approved"
    | "step_denied"
    | "step_started"
    | "step_succeeded"
    | "step_retry_scheduled"
    | "step_failed"
    | "run_cancelled";
  readonly at: number;
  readonly stepId?: string;
  readonly attempt?: number;
  readonly detail?: string;
}

export interface WorkflowRunSnapshot {
  readonly workflowId: string;
  readonly runId: string;
  readonly status: WorkflowRunStatus;
  readonly currentStepId?: string;
  readonly steps: readonly WorkflowStepSnapshot[];
  readonly events: readonly WorkflowRunEvent[];
}

export interface WorkflowRunController {
  snapshot(): WorkflowRunSnapshot;
  start(): WorkflowRunSnapshot;
  beginStep(stepId: string): WorkflowRunSnapshot;
  approveStep(stepId: string): WorkflowRunSnapshot;
  denyStep(stepId: string, reason?: string): WorkflowRunSnapshot;
  completeStep(stepId: string): WorkflowRunSnapshot;
  failStep(stepId: string, error: string, options?: { retryable?: boolean }): WorkflowRunSnapshot;
  cancel(reason?: string): WorkflowRunSnapshot;
}

export function createWorkflowStepIdempotencyKey(runId: string, stepId: string): string {
  const run = runId.trim();
  const step = stepId.trim();
  if (!run || !step) throw new TypeError("runId and stepId must be non-empty");
  return `sedance:${encodeURIComponent(run)}:${encodeURIComponent(step)}`;
}

export function createWorkflowRunController(options: {
  workflowId: string;
  runId: string;
  steps: readonly WorkflowStepDefinition[];
  now?: () => number;
}): WorkflowRunController {
  const workflowId = options.workflowId.trim();
  const runId = options.runId.trim();
  if (!workflowId || !runId) throw new TypeError("workflowId and runId must be non-empty");
  const ids = options.steps.map((step) => step.id.trim());
  if (ids.some((id) => !id) || new Set(ids).size !== ids.length) {
    throw new TypeError("workflow step IDs must be non-empty and unique");
  }
  const now = options.now ?? Date.now;
  const steps = options.steps.map((step) => ({
    id: step.id.trim(),
    status: "pending" as WorkflowStepStatus,
    attempt: 0,
    maxAttempts: Math.max(1, Math.floor(step.maxAttempts ?? 1)),
    requiresApproval: step.requiresApproval === true,
    idempotent: step.idempotent === true,
    lastError: undefined as string | undefined,
  }));
  const events: WorkflowRunEvent[] = [];
  let status: WorkflowRunStatus = "pending";
  let currentStepId: string | undefined;

  const activeStep = () => steps.find((step) => step.id === currentStepId);
  const findStep = (id: string) => {
    const step = steps.find((candidate) => candidate.id === id);
    if (!step) throw new Error(`Unknown workflow step: ${id}`);
    return step;
  };
  const ensureMutable = () => {
    if (status === "succeeded" || status === "failed" || status === "cancelled") {
      throw new Error(`Workflow run is ${status}`);
    }
  };
  const record = (type: WorkflowRunEvent["type"], stepId?: string, detail?: string) => {
    const step = stepId ? findStep(stepId) : undefined;
    events.push({
      type,
      at: now(),
      ...(stepId ? { stepId } : {}),
      ...(step ? { attempt: step.attempt } : {}),
      ...(detail ? { detail } : {}),
    });
  };
  const finishIfComplete = () => {
    if (steps.every((step) => step.status === "succeeded")) {
      status = "succeeded";
      currentStepId = undefined;
    }
  };
  const snapshot = (): WorkflowRunSnapshot => ({
    workflowId,
    runId,
    status,
    ...(currentStepId ? { currentStepId } : {}),
    steps: steps.map((step) => ({ ...step })),
    events: [...events],
  });

  return {
    snapshot,
    start() {
      ensureMutable();
      if (status !== "pending") throw new Error("Workflow run has already started");
      if (steps.length === 0) {
        status = "succeeded";
        return snapshot();
      }
      status = "running";
      record("run_started");
      return snapshot();
    },
    beginStep(stepId) {
      ensureMutable();
      if (status !== "running") throw new Error("Workflow run is not ready to execute a step");
      if (currentStepId) throw new Error("Another workflow step is already active");
      const step = findStep(stepId);
      if (step.status !== "pending") throw new Error("Workflow step is not pending");
      currentStepId = stepId;
      if (step.requiresApproval) {
        step.status = "waiting_approval";
        status = "waiting_approval";
        record("step_approval_requested", stepId);
      } else {
        step.status = "running";
        step.attempt++;
        record("step_started", stepId);
      }
      return snapshot();
    },
    approveStep(stepId) {
      ensureMutable();
      const step = findStep(stepId);
      if (status !== "waiting_approval" || currentStepId !== stepId || step.status !== "waiting_approval") {
        throw new Error("Workflow step is not awaiting approval");
      }
      step.status = "running";
      step.attempt++;
      status = "running";
      record("step_approved", stepId);
      record("step_started", stepId);
      return snapshot();
    },
    denyStep(stepId, reason) {
      ensureMutable();
      const step = findStep(stepId);
      if (status !== "waiting_approval" || currentStepId !== stepId || step.status !== "waiting_approval") {
        throw new Error("Workflow step is not awaiting approval");
      }
      step.status = "cancelled";
      currentStepId = undefined;
      status = "cancelled";
      record("step_denied", stepId, reason);
      return snapshot();
    },
    completeStep(stepId) {
      ensureMutable();
      const step = findStep(stepId);
      if (status !== "running" || currentStepId !== stepId || step.status !== "running") {
        throw new Error("Workflow step is not running");
      }
      step.status = "succeeded";
      currentStepId = undefined;
      record("step_succeeded", stepId);
      finishIfComplete();
      return snapshot();
    },
    failStep(stepId, error, failureOptions = {}) {
      ensureMutable();
      const step = findStep(stepId);
      if (status !== "running" || currentStepId !== stepId || step.status !== "running") {
        throw new Error("Workflow step is not running");
      }
      step.lastError = error;
      currentStepId = undefined;
      if (failureOptions.retryable === true && step.idempotent && step.attempt < step.maxAttempts) {
        step.status = "pending";
        status = "running";
        record("step_retry_scheduled", stepId, error);
      } else {
        step.status = "failed";
        status = "failed";
        record("step_failed", stepId, error);
      }
      return snapshot();
    },
    cancel(reason) {
      if (status === "succeeded" || status === "failed" || status === "cancelled") return snapshot();
      const step = activeStep();
      if (step && step.status !== "succeeded" && step.status !== "failed") {
        step.status = "cancelled";
      }
      currentStepId = undefined;
      status = "cancelled";
      record("run_cancelled", undefined, reason);
      return snapshot();
    },
  };
}
