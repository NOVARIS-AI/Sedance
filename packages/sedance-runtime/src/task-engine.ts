import type { TaskEvent, TaskRun, TaskState, TaskStore } from "./contracts.js";

const ACTIVE_STATES: readonly TaskState[] = [
  "queued",
  "running",
  "waiting_approval",
  "paused",
];

function required(value: string, label: string): string {
  const normalized = value.trim();
  if (!normalized) throw new Error(`${label} is required`);
  return normalized;
}

function validateLeaseMs(leaseMs: number): void {
  if (!Number.isSafeInteger(leaseMs) || leaseMs < 1_000 || leaseMs > 15 * 60_000) {
    throw new Error("leaseMs must be between 1000 and 900000");
  }
}

export class TaskEngine {
  constructor(
    private readonly store: TaskStore,
    private readonly now: () => number = Date.now,
    private readonly id: () => string = () => crypto.randomUUID(),
  ) {}

  async create(input: {
    ownerId: string;
    agentId: string;
    idempotencyKey: string;
  }): Promise<{ run: TaskRun; created: boolean }> {
    const at = this.now();
    const run: TaskRun = {
      id: this.id(),
      ownerId: required(input.ownerId, "ownerId"),
      agentId: required(input.agentId, "agentId"),
      idempotencyKey: required(input.idempotencyKey, "idempotencyKey"),
      state: "queued",
      version: 0,
      createdAt: at,
      updatedAt: at,
    };
    return this.store.createIfAbsent(run, this.event(run.id, "created", run.ownerId, at));
  }

  async claim(runId: string, workerId: string, leaseMs: number): Promise<TaskRun> {
    validateLeaseMs(leaseMs);
    const current = await this.requireRun(runId);
    const at = this.now();
    const updated = await this.store.transition({
      runId,
      expectedVersion: current.version,
      expectedStates: ["queued"],
      patch: {
        state: "running",
        updatedAt: at,
        lease: { workerId: required(workerId, "workerId"), token: this.id(), expiresAt: at + leaseMs },
      },
      event: this.event(runId, "claimed", workerId, at),
    });
    if (!updated) throw new Error("Task is no longer claimable");
    return updated;
  }

  /**
   * Extend a live worker lease. The opaque token fences off stale workers;
   * stores must compare it atomically with the version and state.
   */
  async renewLease(runId: string, workerId: string, leaseToken: string, leaseMs: number): Promise<TaskRun> {
    validateLeaseMs(leaseMs);
    const current = await this.requireRun(runId);
    const at = this.now();
    const normalizedWorkerId = required(workerId, "workerId");
    if (
      current.state !== "running" ||
      !current.lease ||
      current.lease.token !== required(leaseToken, "leaseToken") ||
      current.lease.workerId !== normalizedWorkerId
    ) {
      throw new Error("Worker lease is not owned by this worker and token");
    }
    if (current.lease.expiresAt <= at) throw new Error("Worker lease has expired");
    const updated = await this.store.transition({
      runId,
      expectedVersion: current.version,
      expectedStates: ["running"],
      expectedLease: { token: leaseToken, validAt: at },
      patch: {
        updatedAt: at,
        lease: { workerId: normalizedWorkerId, token: leaseToken, expiresAt: at + leaseMs },
      },
      event: this.event(runId, "lease_renewed", normalizedWorkerId, at),
    });
    if (!updated) throw new Error("Worker lease changed concurrently; reload before retrying");
    return updated;
  }

  /**
   * Recover a crashed worker's run after its lease expires. The old token is
   * replaced, so late events from the previous worker cannot renew the lease.
   */
  async reclaimExpiredLease(runId: string, workerId: string, leaseMs: number): Promise<TaskRun> {
    validateLeaseMs(leaseMs);
    const current = await this.requireRun(runId);
    const at = this.now();
    if (current.state !== "running" || !current.lease) throw new Error("Task has no active worker lease");
    if (current.lease.expiresAt > at) throw new Error("Worker lease has not expired");
    const updated = await this.store.transition({
      runId,
      expectedVersion: current.version,
      expectedStates: ["running"],
      expectedLease: { token: current.lease.token, expiredAt: at },
      patch: {
        updatedAt: at,
        lease: { workerId: required(workerId, "workerId"), token: this.id(), expiresAt: at + leaseMs },
      },
      event: this.event(runId, "lease_reclaimed", workerId, at),
    });
    if (!updated) throw new Error("Expired worker lease changed concurrently; reload before retrying");
    return updated;
  }

  async requestApproval(runId: string, requestedBy: string, reason: string, ttlMs?: number): Promise<TaskRun> {
    const current = await this.requireRun(runId);
    const at = this.now();
    const approval = {
      requestedBy: required(requestedBy, "requestedBy"),
      reason: required(reason, "reason"),
      requestedAt: at,
      ...(ttlMs && Number.isSafeInteger(ttlMs) && ttlMs > 0 ? { expiresAt: at + ttlMs } : {}),
    };
    return this.transition(current, ["running"], {
      state: "waiting_approval",
      approval,
      updatedAt: at,
      lease: undefined,
    }, this.event(runId, "approval_requested", requestedBy, at));
  }

  async resolveApproval(
    runId: string,
    decidedBy: string,
    decision: "approved" | "rejected",
    note?: string,
  ): Promise<TaskRun> {
    const current = await this.requireRun(runId);
    if (!current.approval) throw new Error("Task has no pending approval");
    const at = this.now();
    if (current.approval.expiresAt !== undefined && current.approval.expiresAt <= at) {
      throw new Error("Approval request has expired");
    }
    const approval = { ...current.approval, decision, decidedBy: required(decidedBy, "decidedBy"), decidedAt: at };
    return this.transition(current, ["waiting_approval"], {
      state: decision === "approved" ? "queued" : "cancelled",
      approval,
      updatedAt: at,
      ...(decision === "rejected" ? { error: { code: "APPROVAL_REJECTED", message: note?.trim() || "Approval rejected" } } : {}),
    }, this.event(runId, "approval_resolved", decidedBy, at, { decision }));
  }

  async pause(runId: string, actorId: string): Promise<TaskRun> {
    const current = await this.requireRun(runId);
    const at = this.now();
    return this.transition(current, ["running"], { state: "paused", updatedAt: at, lease: undefined },
      this.event(runId, "paused", actorId, at));
  }

  async resume(runId: string, actorId: string): Promise<TaskRun> {
    const current = await this.requireRun(runId);
    const at = this.now();
    return this.transition(current, ["paused"], { state: "queued", updatedAt: at },
      this.event(runId, "resumed", actorId, at));
  }

  async complete(runId: string, workerId: string, leaseToken: string, result: unknown): Promise<TaskRun> {
    const current = await this.requireRun(runId);
    const at = this.now();
    this.assertOwnedLease(current, workerId, leaseToken, at);
    const updated = await this.store.transition({
      runId,
      expectedVersion: current.version,
      expectedStates: ["running"],
      expectedLease: { token: leaseToken, validAt: at },
      patch: { state: "succeeded", result, updatedAt: at, lease: undefined },
      event: this.event(runId, "completed", workerId, at),
    });
    if (!updated) throw new Error("Worker lease changed concurrently; task completion was rejected");
    return updated;
  }

  async fail(runId: string, workerId: string, leaseToken: string, code: string, message: string): Promise<TaskRun> {
    const current = await this.requireRun(runId);
    const at = this.now();
    this.assertOwnedLease(current, workerId, leaseToken, at);
    const updated = await this.store.transition({
      runId,
      expectedVersion: current.version,
      expectedStates: ["running"],
      expectedLease: { token: leaseToken, validAt: at },
      patch: {
        state: "failed",
        error: { code: required(code, "error code"), message: required(message, "error message") },
        updatedAt: at,
        lease: undefined,
      },
      event: this.event(runId, "failed", workerId, at),
    });
    if (!updated) throw new Error("Worker lease changed concurrently; task failure was rejected");
    return updated;
  }

  async cancel(runId: string, actorId: string, reason = "Cancelled"): Promise<TaskRun> {
    const current = await this.requireRun(runId);
    const at = this.now();
    return this.transition(current, ACTIVE_STATES, {
      state: "cancelled",
      error: { code: "CANCELLED", message: required(reason, "reason") },
      updatedAt: at,
      lease: undefined,
    }, this.event(runId, "cancelled", actorId, at));
  }

  private assertOwnedLease(current: TaskRun, workerId: string, leaseToken: string, at: number): void {
    const normalizedWorkerId = required(workerId, "workerId");
    const normalizedToken = required(leaseToken, "leaseToken");
    if (
      current.state !== "running" ||
      !current.lease ||
      current.lease.workerId !== normalizedWorkerId ||
      current.lease.token !== normalizedToken
    ) {
      throw new Error("Worker lease is not owned by this worker and token");
    }
    if (current.lease.expiresAt <= at) throw new Error("Worker lease has expired");
  }

  private async requireRun(runId: string): Promise<TaskRun> {
    const run = await this.store.get(required(runId, "runId"));
    if (!run) throw new Error("Task not found");
    return run;
  }

  private async transition(
    current: TaskRun,
    expectedStates: readonly TaskState[],
    patch: Partial<TaskRun>,
    event: TaskEvent,
  ): Promise<TaskRun> {
    const updated = await this.store.transition({
      runId: current.id,
      expectedVersion: current.version,
      expectedStates,
      patch,
      event,
    });
    if (!updated) throw new Error("Task changed concurrently; reload before retrying");
    return updated;
  }

  private event(
    runId: string,
    type: TaskEvent["type"],
    actorId: string,
    at: number,
    metadata?: TaskEvent["metadata"],
  ): TaskEvent {
    return { id: this.id(), runId, type, actorId: required(actorId, "actorId"), at, ...(metadata ? { metadata } : {}) };
  }
}
