import { describe, expect, it } from "vitest";
import type { TaskEvent, TaskMutation, TaskRun, TaskStore } from "../src/contracts.js";
import { TaskEngine } from "../src/task-engine.js";

class MemoryTaskStore implements TaskStore {
  private readonly runs = new Map<string, TaskRun>();
  private readonly events = new Map<string, TaskEvent[]>();
  async createIfAbsent(run: TaskRun, event: TaskEvent) {
    const existing = [...this.runs.values()].find((candidate) => candidate.ownerId === run.ownerId && candidate.idempotencyKey === run.idempotencyKey);
    if (existing) return { run: existing, created: false };
    this.runs.set(run.id, run); this.events.set(run.id, [event]); return { run, created: true };
  }
  async get(id: string) { return this.runs.get(id); }
  async transition(mutation: TaskMutation) {
    const current = this.runs.get(mutation.runId);
    if (!current || current.version !== mutation.expectedVersion || !mutation.expectedStates.includes(current.state)) return undefined;
    const fence = mutation.expectedLease;
    if (fence) {
      if (!current.lease || current.lease.token !== fence.token) return undefined;
      if (fence.validAt !== undefined && current.lease.expiresAt <= fence.validAt) return undefined;
      if (fence.expiredAt !== undefined && current.lease.expiresAt > fence.expiredAt) return undefined;
    }
    const updated = { ...current, ...mutation.patch, version: current.version + 1 };
    this.runs.set(updated.id, updated); this.events.get(updated.id)?.push(mutation.event); return updated;
  }
  async listEvents(id: string) { return this.events.get(id) ?? []; }
}

describe("SEDANCE task engine", () => {
  it("deduplicates creation by owner and idempotency key", async () => {
    const engine = new TaskEngine(new MemoryTaskStore(), () => 100, () => "task-id");
    const first = await engine.create({ ownerId: "owner-a", agentId: "agent-a", idempotencyKey: "message-1" });
    const second = await engine.create({ ownerId: "owner-a", agentId: "agent-a", idempotencyKey: "message-1" });
    expect(first.created).toBe(true); expect(second.created).toBe(false); expect(second.run.id).toBe(first.run.id);
  });
  it("requires approval before a gated task can be claimed again", async () => {
    const store = new MemoryTaskStore(); let id = 0;
    const engine = new TaskEngine(store, () => 1000, () => `id-${++id}`);
    const created = await engine.create({ ownerId: "owner-a", agentId: "agent-a", idempotencyKey: "m-1" });
    const claimed = await engine.claim(created.run.id, "worker-a", 5000);
    const waiting = await engine.requestApproval(claimed.id, "agent-a", "External side effect");
    expect(waiting.state).toBe("waiting_approval");
    await expect(engine.claim(waiting.id, "worker-a", 5000)).rejects.toThrow("no longer claimable");
    const queued = await engine.resolveApproval(waiting.id, "owner-a", "approved");
    expect(queued.state).toBe("queued");
    expect((await engine.claim(queued.id, "worker-a", 5000)).state).toBe("running");
  });
  it("renews a live lease and rejects renewal after expiry", async () => {
    let now = 1000; let id = 0;
    const engine = new TaskEngine(new MemoryTaskStore(), () => now, () => `id-${++id}`);
    const created = await engine.create({ ownerId: "owner-a", agentId: "agent-a", idempotencyKey: "lease-1" });
    const claimed = await engine.claim(created.run.id, "worker-a", 2000);
    const renewed = await engine.renewLease(claimed.id, "worker-a", claimed.lease!.token, 3000);
    expect(renewed.lease?.expiresAt).toBe(4000);
    now = 4000;
    await expect(engine.renewLease(claimed.id, "worker-a", claimed.lease!.token, 3000)).rejects.toThrow("expired");
  });
  it("reclaims an expired lease with a new fencing token", async () => {
    let now = 1000; let id = 0;
    const engine = new TaskEngine(new MemoryTaskStore(), () => now, () => `id-${++id}`);
    const created = await engine.create({ ownerId: "owner-a", agentId: "agent-a", idempotencyKey: "lease-2" });
    const oldWorker = await engine.claim(created.run.id, "worker-a", 1000);
    now = 2000;
    const recovered = await engine.reclaimExpiredLease(oldWorker.id, "worker-b", 5000);
    expect(recovered.lease?.workerId).toBe("worker-b");
    expect(recovered.lease?.token).not.toBe(oldWorker.lease?.token);
    await expect(engine.renewLease(recovered.id, "worker-a", oldWorker.lease!.token, 5000)).rejects.toThrow("not owned");
  });
  it("only lets the current live lease owner complete a task", async () => {
    let now = 1000; let id = 0;
    const engine = new TaskEngine(new MemoryTaskStore(), () => now, () => `id-${++id}`);
    const created = await engine.create({ ownerId: "owner-a", agentId: "agent-a", idempotencyKey: "complete-1" });
    const claimed = await engine.claim(created.run.id, "worker-a", 1000);
    await expect(engine.complete(claimed.id, "worker-b", claimed.lease!.token, { ok: true })).rejects.toThrow("not owned");
    await expect(engine.complete(claimed.id, "worker-a", "stale-token", { ok: true })).rejects.toThrow("not owned");
    const completed = await engine.complete(claimed.id, "worker-a", claimed.lease!.token, { ok: true });
    expect(completed.state).toBe("succeeded");
    expect(completed.lease).toBeUndefined();
  });
  it("does not accept completion from an expired worker lease", async () => {
    let now = 1000; let id = 0;
    const engine = new TaskEngine(new MemoryTaskStore(), () => now, () => `id-${++id}`);
    const created = await engine.create({ ownerId: "owner-a", agentId: "agent-a", idempotencyKey: "complete-2" });
    const claimed = await engine.claim(created.run.id, "worker-a", 1000);
    now = 2000;
    await expect(engine.complete(claimed.id, "worker-a", claimed.lease!.token, { ok: true })).rejects.toThrow("expired");
    const reclaimed = await engine.reclaimExpiredLease(claimed.id, "worker-b", 3000);
    const failed = await engine.fail(reclaimed.id, "worker-b", reclaimed.lease!.token, "EXECUTION_FAILED", "sandbox exited");
    expect(failed.state).toBe("failed");
  });
  it("records cancellation as terminal", async () => {
    const engine = new TaskEngine(new MemoryTaskStore(), () => 100, () => "fixed-id");
    const created = await engine.create({ ownerId: "owner-a", agentId: "agent-a", idempotencyKey: "m-2" });
    const cancelled = await engine.cancel(created.run.id, "owner-a", "User requested cancellation");
    expect(cancelled.state).toBe("cancelled");
    await expect(engine.resume(cancelled.id, "owner-a")).rejects.toThrow("Task changed concurrently");
  });
});
