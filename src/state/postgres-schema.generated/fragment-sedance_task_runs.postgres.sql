-- Generated runtime DDL; the owner supplies search_path and the transaction.

CREATE TABLE "sedance_task_runs" (
  "run_id" text COLLATE "C" NOT NULL,
  "owner_id" text COLLATE "C" NOT NULL,
  "agent_id" text COLLATE "C" NOT NULL,
  "idempotency_key" text COLLATE "C" NOT NULL,
  "state" text COLLATE "C" NOT NULL,
  "version" bigint NOT NULL,
  "lease_worker_id" text COLLATE "C",
  "lease_token" text COLLATE "C",
  "lease_expires_at_ms" bigint,
  "run_json" text COLLATE "C" NOT NULL,
  "created_at_ms" bigint NOT NULL,
  "updated_at_ms" bigint NOT NULL,
  PRIMARY KEY ("run_id"),
  CHECK (("state" IN ('queued', 'running', 'waiting_approval', 'paused', 'succeeded', 'failed', 'cancelled'))),
  CHECK (("version" >= 0)),
  UNIQUE ("owner_id", "idempotency_key")
);

CREATE INDEX "idx_sedance_task_runs_owner_state" ON "sedance_task_runs" (("owner_id") ASC, ("state") ASC, ("updated_at_ms") ASC);
