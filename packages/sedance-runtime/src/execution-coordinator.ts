import type {
  ExecutionDriver,
  ExecutionEvent,
  ExecutionHandle,
  ExecutionSpec,
  TaskRun,
} from "./contracts.js";
import { validateExecutionSpec } from "./execution-policy.js";
import { TaskEngine } from "./task-engine.js";

export type ExecutionCoordinatorOptions = {
  tasks: TaskEngine;
  driver: ExecutionDriver;
  workerId: string;
  leaseMs?: number;
  onEvent?: (runId: string, event: ExecutionEvent) => void;
};

type ActiveExecution = {
  controller: AbortController;
  handle?: ExecutionHandle;
  renewalTimer?: ReturnType<typeof setInterval>;
  renewalInFlight?: boolean;
  renewalPromise?: Promise<void>;
};

function errorMessage(_error: unknown): string {
  // Driver/validation errors may contain command, environment or credential data.
  return "Execution failed. Check the worker’s redacted diagnostics.";
}

/**
 * Coordinates durable task claims with an injected OpenClaw execution driver.
 *
 * The driver must use OpenClaw's admitted sandbox/approval/lifecycle APIs. This
 * coordinator deliberately does not launch Docker, Podman, shells or processes
 * itself, and it never turns a task approval into an execution-policy bypass.
 */
export class ExecutionCoordinator {
  private readonly active = new Map<string, ActiveExecution>();
  private readonly leaseMs: number;

  constructor(private readonly options: ExecutionCoordinatorOptions) {
    if (!options.workerId.trim()) throw new Error("workerId is required");
    this.leaseMs = options.leaseMs ?? 60_000;
    if (!Number.isSafeInteger(this.leaseMs) || this.leaseMs < 1_000 || this.leaseMs > 900_000) {
      throw new Error("leaseMs must be between 1000 and 900000");
    }
  }

  async execute(runId: string, spec: ExecutionSpec): Promise<TaskRun> {
    if (this.active.has(runId)) throw new Error("This worker is already executing the task");
    const active: ActiveExecution = { controller: new AbortController() };
    this.active.set(runId, active);
    let claimed: TaskRun | undefined;

    try {
      claimed = await this.options.tasks.claim(runId, this.options.workerId, this.leaseMs);
      if (spec.runId !== claimed.id || spec.ownerId !== claimed.ownerId || spec.agentId !== claimed.agentId) {
        throw new Error("Execution identity does not match the claimed task");
      }
      validateExecutionSpec(spec);
      active.controller.signal.throwIfAborted();
      active.renewalTimer = setInterval(() => {
        if (active.renewalInFlight || active.controller.signal.aborted || !claimed?.lease) return;
        active.renewalInFlight = true;
        active.renewalPromise = this.options.tasks.renewLease(
          claimed.id,
          this.options.workerId,
          claimed.lease.token,
          this.leaseMs,
        ).then((renewed) => {
          claimed = renewed;
        }).catch(async () => {
          active.controller.abort("Worker lease could not be renewed");
          if (active.handle) {
            try {
              await this.options.driver.cancel(active.handle.id, "Worker lease was lost");
            } catch {
              // Durable fencing prevents this worker from committing stale results.
            }
          }
        }).finally(() => {
          active.renewalInFlight = false;
        });
      }, Math.max(500, Math.floor(this.leaseMs / 3)));

      const handle = await this.options.driver.start(spec, active.controller.signal);
      active.handle = handle;
      if (active.controller.signal.aborted) {
        await this.options.driver.cancel(handle.id, "Task was cancelled while the worker was starting");
        throw new Error("Execution was cancelled");
      }

      // Drain output independently of result settlement. A broken observer must
      // never change the task's execution outcome.
      void this.drainEvents(runId, handle.events);
      const result = await handle.result;
      if (active.renewalTimer) clearInterval(active.renewalTimer);
      active.renewalTimer = undefined;
      await active.renewalPromise;
      active.controller.signal.throwIfAborted();
      if (result.exitCode !== 0) {
        throw new Error("Execution returned a non-zero exit code");
      }
      return await this.options.tasks.complete(
        claimed.id,
        this.options.workerId,
        claimed.lease!.token,
        { driverId: this.options.driver.id, exitCode: result.exitCode },
      );
    } catch (error) {
      if (claimed?.lease && !active.controller.signal.aborted) {
        try {
          return await this.options.tasks.fail(
            claimed.id,
            this.options.workerId,
            claimed.lease.token,
            "EXECUTION_FAILED",
            errorMessage(error),
          );
        } catch {
          // A cancellation, lease expiry or replacement worker may have won
          // the race. Never overwrite the newer durable state.
        }
      }
      throw error;
    } finally {
      if (active.renewalTimer) clearInterval(active.renewalTimer);
      if (this.active.get(runId) === active) this.active.delete(runId);
    }
  }

  async cancel(runId: string, actorId: string, reason = "Cancelled by user"): Promise<TaskRun> {
    const cancelled = await this.options.tasks.cancel(runId, actorId, reason);
    const active = this.active.get(runId);
    if (active) {
      active.controller.abort(reason);
      if (active.handle) {
        await this.options.driver.cancel(active.handle.id, reason);
      }
    }
    return cancelled;
  }

  private async drainEvents(runId: string, events: AsyncIterable<ExecutionEvent>): Promise<void> {
    try {
      for await (const event of events) {
        try {
          this.options.onEvent?.(runId, event);
        } catch {
          // Event observers are presentation/telemetry only; isolate failures.
        }
      }
    } catch {
      // The driver's result promise is authoritative for task settlement.
    }
  }
}
