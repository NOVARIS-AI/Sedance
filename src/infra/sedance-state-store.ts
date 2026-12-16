import type {
  SkillProposal,
  SkillProposalState,
  SkillStore,
  TaskEvent,
  TaskMutation,
  TaskRun,
  TaskStore,
} from "../../packages/sedance-runtime/src/contracts.js";
import { runOpenClawStateWriteTransaction } from "../state/openclaw-state-db.js";
import { ensureSedanceRuntimeSchema } from "../state/openclaw-state-db-schema-additive.js";
import type { OpenClawStateDatabaseOptions } from "../state/openclaw-state-db-contract.js";
import type { EngineConnection } from "./sql-connection.js";

export type StateOperation<T> = (database: EngineConnection) => T;
export type StateTransaction = <T>(operation: StateOperation<T>) => T;

function parseJson<T>(value: unknown, label: string): T {
  if (typeof value !== "string") {
    throw new Error(`SEDANCE state row is missing valid ${label} JSON`);
  }
  try {
    return JSON.parse(value) as T;
  } catch {
    throw new Error(`SEDANCE state row contains invalid ${label} JSON`);
  }
}

function changed(result: { changes: number | bigint }): boolean {
  return Number(result.changes) > 0;
}

function insertTaskEvent(database: EngineConnection, event: TaskEvent): void {
  database.prepare(
    `INSERT INTO sedance_task_events
      (event_id, run_id, event_type, actor_id, occurred_at_ms, event_json)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(event.id, event.runId, event.type, event.actorId, event.at, JSON.stringify(event));
}

export class OpenClawTaskStore implements TaskStore {
  constructor(private readonly transact: StateTransaction) {}

  async createIfAbsent(run: TaskRun, event: TaskEvent): Promise<{ run: TaskRun; created: boolean }> {
    return this.transact((database) => {
      const result = database.prepare(
        `INSERT INTO sedance_task_runs
          (run_id, owner_id, agent_id, idempotency_key, state, version,
           lease_worker_id, lease_token, lease_expires_at_ms, run_json, created_at_ms, updated_at_ms)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(owner_id, idempotency_key) DO NOTHING`,
      ).run(
        run.id,
        run.ownerId,
        run.agentId,
        run.idempotencyKey,
        run.state,
        run.version,
        run.lease?.workerId ?? null,
        run.lease?.token ?? null,
        run.lease?.expiresAt ?? null,
        JSON.stringify(run),
        run.createdAt,
        run.updatedAt,
      );
      const created = changed(result);
      if (created) {
        if (event.runId !== run.id) throw new Error("Task creation event runId does not match the task");
        insertTaskEvent(database, event);
      }
      const row = database.prepare(
        `SELECT run_json FROM sedance_task_runs
         WHERE owner_id = ? AND idempotency_key = ?`,
      ).get(run.ownerId, run.idempotencyKey);
      if (!row) throw new Error("SEDANCE task insert did not produce a readable row");
      return { run: parseJson<TaskRun>(row.run_json, "task"), created };
    });
  }

  async get(runId: string): Promise<TaskRun | undefined> {
    return this.transact((database) => {
      const row = database.prepare(
        "SELECT run_json FROM sedance_task_runs WHERE run_id = ?",
      ).get(runId);
      return row ? parseJson<TaskRun>(row.run_json, "task") : undefined;
    });
  }

  async transition(mutation: TaskMutation): Promise<TaskRun | undefined> {
    return this.transact((database) => {
      if (mutation.event.runId !== mutation.runId) {
        throw new Error("Task transition event runId does not match the task");
      }
      const row = database.prepare(
        "SELECT run_json FROM sedance_task_runs WHERE run_id = ?",
      ).get(mutation.runId);
      if (!row) return undefined;
      const current = parseJson<TaskRun>(row.run_json, "task");
      if (
        mutation.expectedStates.length === 0 ||
        current.version !== mutation.expectedVersion ||
        !mutation.expectedStates.includes(current.state)
      ) {
        return undefined;
      }
      const next: TaskRun = {
        ...current,
        ...mutation.patch,
        id: current.id,
        ownerId: current.ownerId,
        agentId: current.agentId,
        idempotencyKey: current.idempotencyKey,
        createdAt: current.createdAt,
        version: current.version + 1,
      };
      const conditions = [
        "run_id = ?",
        "version = ?",
        `state IN (${mutation.expectedStates.map(() => "?").join(", ")})`,
      ];
      const values: Array<string | number | null> = [
        next.state,
        next.version,
        next.lease?.workerId ?? null,
        next.lease?.token ?? null,
        next.lease?.expiresAt ?? null,
        JSON.stringify(next),
        next.updatedAt,
        mutation.runId,
        mutation.expectedVersion,
        ...mutation.expectedStates,
      ];
      if (mutation.expectedLease) {
        conditions.push("lease_token = ?");
        values.push(mutation.expectedLease.token);
        if (mutation.expectedLease.validAt !== undefined) {
          conditions.push("lease_expires_at_ms > ?");
          values.push(mutation.expectedLease.validAt);
        }
        if (mutation.expectedLease.expiredAt !== undefined) {
          conditions.push("lease_expires_at_ms <= ?");
          values.push(mutation.expectedLease.expiredAt);
        }
      }
      const update = database.prepare(
        `UPDATE sedance_task_runs
         SET state = ?, version = ?, lease_worker_id = ?, lease_token = ?,
             lease_expires_at_ms = ?, run_json = ?, updated_at_ms = ?
         WHERE ${conditions.join(" AND ")}`,
      ).run(...values);
      if (!changed(update)) return undefined;
      insertTaskEvent(database, mutation.event);
      return next;
    });
  }

  async listEvents(runId: string): Promise<TaskEvent[]> {
    return this.transact((database) => database.prepare(
      `SELECT event_json FROM sedance_task_events
       WHERE run_id = ? ORDER BY occurred_at_ms ASC, event_id ASC`,
    ).all(runId).map((row) => parseJson<TaskEvent>(row.event_json, "task event")));
  }
}

export class OpenClawSkillStore implements SkillStore {
  constructor(private readonly transact: StateTransaction) {}

  async create(proposal: SkillProposal): Promise<void> {
    this.transact((database) => {
      database.prepare(
        `INSERT INTO sedance_skill_proposals
          (proposal_id, owner_id, state, version, proposal_json, created_at_ms, updated_at_ms)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        proposal.id,
        proposal.ownerId,
        proposal.state,
        proposal.version,
        JSON.stringify(proposal),
        proposal.createdAt,
        proposal.updatedAt,
      );
    });
  }

  async get(id: string): Promise<SkillProposal | undefined> {
    return this.transact((database) => {
      const row = database.prepare(
        "SELECT proposal_json FROM sedance_skill_proposals WHERE proposal_id = ?",
      ).get(id);
      return row ? parseJson<SkillProposal>(row.proposal_json, "skill proposal") : undefined;
    });
  }

  async transition(
    id: string,
    expectedVersion: number,
    expectedStates: readonly SkillProposalState[],
    patch: Partial<Omit<SkillProposal, "id" | "ownerId" | "createdAt">>,
  ): Promise<SkillProposal | undefined> {
    return this.transact((database) => {
      if (expectedStates.length === 0) return undefined;
      const row = database.prepare(
        "SELECT proposal_json FROM sedance_skill_proposals WHERE proposal_id = ?",
      ).get(id);
      if (!row) return undefined;
      const current = parseJson<SkillProposal>(row.proposal_json, "skill proposal");
      if (current.version !== expectedVersion || !expectedStates.includes(current.state)) {
        return undefined;
      }
      const next: SkillProposal = {
        ...current,
        ...patch,
        id: current.id,
        ownerId: current.ownerId,
        createdAt: current.createdAt,
        version: current.version + 1,
      };
      const result = database.prepare(
        `UPDATE sedance_skill_proposals
         SET state = ?, version = ?, proposal_json = ?, updated_at_ms = ?
         WHERE proposal_id = ? AND version = ?
           AND state IN (${expectedStates.map(() => "?").join(", ")})`,
      ).run(
        next.state,
        next.version,
        JSON.stringify(next),
        next.updatedAt,
        id,
        expectedVersion,
        ...expectedStates,
      );
      return changed(result) ? next : undefined;
    });
  }
}

/**
 * Creates production stores backed by OpenClaw's admitted state database.
 * Every operation runs inside the managed state transaction boundary. The
 * feature schema is ensured before the operation, and task CAS + event append
 * therefore commit or roll back together on both supported database engines.
 */
export function createOpenClawStateStores(options: OpenClawStateDatabaseOptions = {}): {
  tasks: OpenClawTaskStore;
  skills: OpenClawSkillStore;
} {
  const transact: StateTransaction = <T>(operation: StateOperation<T>): T =>
    runOpenClawStateWriteTransaction(
      ({ db }) => {
        ensureSedanceRuntimeSchema(db);
        return operation(db);
      },
      options,
      { operationLabel: "sedance.state.store" },
    );
  return {
    tasks: new OpenClawTaskStore(transact),
    skills: new OpenClawSkillStore(transact),
  };
}
