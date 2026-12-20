import { describe, expect, it, vi } from "vitest";
import type {
  ExecutionDriver,
  ExecutionEvent,
  ExecutionSpec,
  TaskEvent,
  TaskMutation,
  TaskRun,
  TaskStore,
} from "../src/contracts.js";
import { ExecutionCoordinator } from "../src/execution-coordinator.js";
import { TaskEngine } from "../src/task-engine.js";

class MemoryTaskStore implements TaskStore {
  private readonly runs = new Map<string, TaskRun>();
  private readonly events = new Map<string, TaskEvent[]>();

  async createIfAbsent(run: TaskRun, event: TaskEvent) {
    const existing = [...this.runs.values()].find(
      (candidate) => candidate.ownerId === run.ownerId && candidate.idempotencyKey === run.idempotencyKey,
    );
    if (existing) return { run: existing, created: false };
    this.runs.set(run.id, run);
    this.events.set(run.id, [event]);
    return { run, created: true };
  }

  async get(id: string) { return this.runs.get(id); }

  async transition(mutation: TaskMutation) {
    const current = this.runs.get(mutation.runId);
    if (!current || current.version !== mutation.expectedVersion || !mutation.expectedStates.includes(current.state)) {
      return undefined;
    }
    const fence = mutation.expectedLease;
    if (fence) {
      if (!current.lease || current.lease.token !== fence.token) return undefined;
      if (fence.validAt !== undefined && current.lease.expiresAt <= fence.validAt) return undefined;
      if (fence.expiredAt !== undefined && current.lease.expiresAt > fence.expiredAt) return undefined;
    }
    const updated = { ...current, ...mutation.patch, version: current.version + 1 };
    this.runs.set(updated.id, updated);
    this.events.get(updated.id)?.push(mutation.event);
    return updated;
  }

  async listEvents(id: string) { return this.events.get(id) ?? []; }
}

function makeSpec(run: TaskRun): ExecutionSpec {
  return {
    runId: run.id,
    ownerId: run.ownerId,
    agentId: run.agentId,
    command: "printf 'hello\\n'",
    image: "registry.example/worker:1.2.3",
    mounts: [{ sourceRef: "workspace:owner-a", target: "/workspace", readOnly: true }],
    environment: { LANG: "C.UTF-8" },
    credentialRefs: [],
    network: { mode: "none" },
    limits: { timeoutMs: 10_000, memoryMb: 512, cpuShares: 256, pids: 64 },
  };
}

function emptyEvents(): AsyncIterable<ExecutionEvent> {
  return { async *[Symbol.asyncIterator]() {} };
}

describe("SEDANCE execution coordinator", () => {
  async function setup(driver: ExecutionDriver) {
    let id = 0;
    const tasks = new TaskEngine(new MemoryTaskStore(), () => 1_000, () => `id-${++id}`);
    const created = await tasks.create({
      ownerId: "owner-a",
      agentId: "agent-a",
      idempotencyKey: "message-1",
    });
    const coordinator = new ExecutionCoordinator({
      tasks,
      driver,
      workerId: "worker-a",
      leaseMs: 3_000,
    });
    return { tasks, created: created.run, coordinator };
  }

  it("runs a claimed task through the injected driver and records its result", async () => {
    const start = vi.fn(async () => ({
      id: "handle-1",
      events: emptyEvents(),
      result: Promise.resolve({ exitCode: 0 }),
    }));
    const driver: ExecutionDriver = { id: "openclaw-test-driver", start, cancel: vi.fn() };
    const { tasks, created, coordinator } = await setup(driver);

    const completed = await coordinator.execute(created.id, makeSpec(created));

    expect(start).toHaveBeenCalledOnce();
    expect(completed.state).toBe("succeeded");
    expect(completed.result).toEqual({ driverId: "openclaw-test-driver", exitCode: 0 });
    expect((await tasks.get(created.id))?.state).toBe("succeeded");
  });

  it("does not start a task while approval is pending", async () => {
    const start = vi.fn();
    const driver: ExecutionDriver = {
      id: "openclaw-test-driver",
      start,
      cancel: vi.fn(),
    };
    const { tasks, created, coordinator } = await setup(driver);
    const claimed = await tasks.claim(created.id, "other-worker", 3_000);
    await tasks.requestApproval(claimed.id, "owner-a", "Approval required");

    await expect(coordinator.execute(created.id, makeSpec(created))).rejects.toThrow("no longer claimable");
    expect(start).not.toHaveBeenCalled();
  });

  it("rejects mismatched task identity before starting the driver", async () => {
    const start = vi.fn();
    const driver: ExecutionDriver = { id: "openclaw-test-driver", start, cancel: vi.fn() };
    const { tasks, created, coordinator } = await setup(driver);

    await expect(
      coordinator.execute(created.id, { ...makeSpec(created), ownerId: "owner-b" }),
    ).resolves.toMatchObject({ state: "failed", error: { code: "EXECUTION_FAILED" } });
    expect(start).not.toHaveBeenCalled();
    expect((await tasks.get(created.id))?.ownerId).toBe("owner-a");
  });

  it("cancels the active driver and preserves the cancelled task state", async () => {
    let resolveResult!: (value: { exitCode: number }) => void;
    const result = new Promise<{ exitCode: number }>((resolve) => { resolveResult = resolve; });
    const cancel = vi.fn(async () => { resolveResult({ exitCode: 130 }); });
    const driver: ExecutionDriver = {
      id: "openclaw-test-driver",
      start: vi.fn(async () => ({ id: "handle-2", events: emptyEvents(), result })),
      cancel,
    };
    const { tasks, created, coordinator } = await setup(driver);
    const executing = coordinator.execute(created.id, makeSpec(created));
    await vi.waitFor(() => expect(driver.start).toHaveBeenCalledOnce());
    await new Promise((resolve) => setTimeout(resolve, 0));

    const cancelled = await coordinator.cancel(created.id, "owner-a", "Stop requested");
    await expect(executing).rejects.toThrow();
    expect(cancel).toHaveBeenCalledWith("handle-2", "Stop requested");
    expect(cancelled.state).toBe("cancelled");
    expect((await tasks.get(created.id))?.state).toBe("cancelled");
  });
});
