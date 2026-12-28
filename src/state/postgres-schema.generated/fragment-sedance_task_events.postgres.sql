-- Generated runtime DDL; the owner supplies search_path and the transaction.

CREATE TABLE "sedance_task_events" (
  "event_id" text COLLATE "C" NOT NULL,
  "run_id" text COLLATE "C" NOT NULL,
  "event_type" text COLLATE "C" NOT NULL,
  "actor_id" text COLLATE "C" NOT NULL,
  "occurred_at_ms" bigint NOT NULL,
  "event_json" text COLLATE "C" NOT NULL,
  PRIMARY KEY ("event_id")
);

CREATE INDEX "idx_sedance_task_events_run_time" ON "sedance_task_events" (("run_id") ASC, ("occurred_at_ms") ASC, ("event_id") ASC);

ALTER TABLE "sedance_task_events" ADD FOREIGN KEY ("run_id") REFERENCES "sedance_task_runs" ("run_id") ON UPDATE NO ACTION ON DELETE CASCADE NOT DEFERRABLE;
