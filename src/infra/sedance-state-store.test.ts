import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import type { SkillProposal, TaskEvent, TaskRun } from "../../packages/sedance-runtime/src/contracts.js";
import {
  OpenClawSkillStore,
  OpenClawTaskStore,
  type StateTransaction,
} from "./sedance-state-store.js";
import type { EngineConnection } from "./sql-connection.js";

const databases: DatabaseSync[] = [];

function createStores() {
  const database = new DatabaseSync(":memory:");
  databases.push(database);
  database.exec("PRAGMA foreign_keys = ON");
  database.exec(`
    CREATE TABLE sedance_task_runs (
      run_id TEXT NOT NULL PRIMARY KEY,
      owner_id TEXT NOT NULL,
      agent_id TEXT NOT NULL,
      idempotency_key TEXT NOT NULL,
      state TEXT NOT NULL,
      version INTEGER NOT NULL,
      lease_worker_id TEXT,
      lease_token TEXT,
      lease_expires_at_ms INTEGER,
      run_json TEXT NOT NULL,
      created_at_ms INTEGER NOT NULL,
      updated_at_ms INTEGER NOT NULL,
      UNIQUE (owner_id, idempotency_key)
    );
    CREATE TABLE sedance_task_events (
      event_id TEXT NOT NULL PRIMARY KEY,
      run_id TEXT NOT NULL REFERENCES sedance_task_runs(run_id) ON DELETE CASCADE,
      event_type TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      occurred_at_ms INTEGER NOT NULL,
      event_json TEXT NOT NULL
    );
    CREATE TABLE sedance_skill_proposals (
      proposal_id TEXT NOT NULL PRIMARY KEY,
      owner_id TEXT NOT NULL,
      state TEXT NOT NULL,
      version INTEGER NOT NULL,
      proposal_json TEXT NOT NULL,
      created_at_ms INTEGER NOT NULL,
      updated_at_ms INTEGER NOT NULL
    );
  `);
  const transact: StateTransaction = <T>(operation: (db: EngineConnection) => T): T => {
    database.exec("BEGIN IMMEDIATE");
    try {
      const result = operation(database);
      database.exec("COMMIT");
      return result;
    } catch (error) {
      database.exec("ROLLBACK");
      throw error;
    }
  };
  return {
    tasks: new OpenClawTaskStore(transact),
    skills: new OpenClawSkillStore(transact),
    database,
  };
}

afterEach(() => {
  for (const database of databases.splice(0)) database.close();
});

function task(id: string, idempotencyKey = "request-1"): TaskRun {
  return {
    id,
    ownerId: "owner-1",
    agentId: "agent-1",
    idempotencyKey,
    state: "queued",
    version: 0,
    createdAt: 100,
    updatedAt: 100,
  };
}

function event(id: string, runId: string, type: TaskEvent["type"] = "created"): TaskEvent {
  return { id, runId, type, at: 100, actorId: "owner-1" };
}

describe("OpenClaw-backed SEDANCE stores", () => {
  it("enforces idempotent task creation and writes only one creation event", async () => {
    const stores = createStores();
    const first = await stores.tasks.createIfAbsent(task("run-1"), event("event-1", "run-1"));
    const duplicate = await stores.tasks.createIfAbsent(
      task("run-2"),
      event("event-2", "run-2"),
    );
    expect(first.created).toBe(true);
    expect(duplicate.created).toBe(false);
    expect(duplicate.run.id).toBe("run-1");
    expect(await stores.tasks.listEvents("run-1")).toHaveLength(1);
    expect(await stores.tasks.get("run-2")).toBeUndefined();
  });

  it("commits task compare-and-set and event append together", async () => {
    const stores = createStores();
    await stores.tasks.createIfAbsent(task("run-1"), event("event-1", "run-1"));
    const started = await stores.tasks.transition({
      runId: "run-1",
      expectedVersion: 0,
      expectedStates: ["queued"],
      patch: {
        state: "running",
        updatedAt: 200,
        lease: { workerId: "worker-1", token: "lease-1", expiresAt: 500 },
      },
      event: event("event-2", "run-1", "claimed"),
    });
    expect(started?.version).toBe(1);
    expect(started?.state).toBe("running");
    expect(await stores.tasks.transition({
      runId: "run-1",
      expectedVersion: 0,
      expectedStates: ["queued"],
      patch: { state: "cancelled", updatedAt: 300 },
      event: event("event-3", "run-1", "cancelled"),
    })).toBeUndefined();
    expect((await stores.tasks.listEvents("run-1")).map((entry) => entry.id)).toEqual([
      "event-1",
      "event-2",
    ]);
  });

  it("rolls back a task state update if its event cannot be appended", async () => {
    const stores = createStores();
    await stores.tasks.createIfAbsent(task("run-1"), event("event-1", "run-1"));
    await expect(stores.tasks.transition({
      runId: "run-1",
      expectedVersion: 0,
      expectedStates: ["queued"],
      patch: { state: "cancelled", updatedAt: 200 },
      event: event("event-1", "run-1", "cancelled"),
    })).rejects.toThrow();
    expect((await stores.tasks.get("run-1"))?.state).toBe("queued");
    expect(await stores.tasks.listEvents("run-1")).toHaveLength(1);
  });

  it("enforces lease-token and expiry fencing in the SQL compare-and-set", async () => {
    const stores = createStores();
    await stores.tasks.createIfAbsent(task("run-1"), event("event-1", "run-1"));
    await stores.tasks.transition({
      runId: "run-1",
      expectedVersion: 0,
      expectedStates: ["queued"],
      patch: {
        state: "running",
        updatedAt: 200,
        lease: { workerId: "worker-1", token: "lease-1", expiresAt: 500 },
      },
      event: event("event-2", "run-1", "claimed"),
    });
    const rejected = await stores.tasks.transition({
      runId: "run-1",
      expectedVersion: 1,
      expectedStates: ["running"],
      expectedLease: { token: "stale-token", validAt: 300 },
      patch: { state: "succeeded", updatedAt: 300, lease: undefined },
      event: event("event-3", "run-1", "completed"),
    });
    expect(rejected).toBeUndefined();
    const accepted = await stores.tasks.transition({
      runId: "run-1",
      expectedVersion: 1,
      expectedStates: ["running"],
      expectedLease: { token: "lease-1", validAt: 300 },
      patch: { state: "succeeded", updatedAt: 300, lease: undefined },
      event: event("event-4", "run-1", "completed"),
    });
    expect(accepted?.state).toBe("succeeded");
    expect(await stores.tasks.listEvents("run-1")).toHaveLength(3);
  });

  it("persists governed skill transitions with version compare-and-set", async () => {
    const stores = createStores();
    const proposal: SkillProposal = {
      id: "skill-1",
      ownerId: "owner-1",
      name: "Calendar helper",
      description: "A test skill proposal",
      sourceRunId: "run-1",
      version: 0,
      state: "proposed",
      permissions: ["calendar.read"],
      contentDigest: "sha256:abc123",
      createdAt: 100,
      updatedAt: 100,
    };
    await stores.skills.create(proposal);
    const review = await stores.skills.transition("skill-1", 0, ["proposed"], {
      state: "in_review",
      updatedAt: 200,
    });
    expect(review?.version).toBe(1);
    expect(review?.state).toBe("in_review");
    expect(await stores.skills.transition("skill-1", 0, ["proposed"], {
      state: "approved",
      updatedAt: 300,
    })).toBeUndefined();
    expect((await stores.skills.get("skill-1"))?.state).toBe("in_review");
  });
});
