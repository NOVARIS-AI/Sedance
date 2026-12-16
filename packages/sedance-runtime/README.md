# @sedance/runtime

SEDANCE-owned task, skill-governance and execution contracts informed by the comparative review of Hermes Agent, NanoClaw and ZeroClaw. The package deliberately does not embed a second agent loop or Gateway.

## Included

- Task lifecycle service with idempotent creation, optimistic concurrency, approval gates, pause/resume, cancellation and terminal results.
- Worker leases with bounded renewal, expiry recovery and opaque fencing tokens. Renewal, completion and failure are accepted only from the current worker with a live token.
- Governed skill lifecycle: proposal, review, test evidence, approval, activation, rejection and revocation.
- Execution-driver contract and validation for bounded resource limits, explicit mount targets, opaque credential references, non-secret environment variables and explicit network policy.

## Production persistence

`src/infra/sedance-state-store.ts` implements the TaskStore and SkillStore interfaces over OpenClaw's admitted shared-state database. It uses the managed state transaction boundary and the existing first-use schema helper; it does not open a second database or add a database dependency.

Task creation uses the database uniqueness constraint on owner plus idempotency key. Task state compare-and-set, lease-token/expiry fencing and event append execute in one transaction. A failed compare-and-set does not append an event, and an event-append failure rolls back the task update. Skill proposal changes use version/state compare-and-set.

`src/infra/sedance-runtime.ts` assembles TaskEngine and SkillGovernance over these persistent stores. Gateway handlers should use this factory rather than creating independent stores or opening database connections.

The state schema owns the SEDANCE task/event/skill tables and their first-use indexes. Existing SQLite and PostgreSQL state-database admission, ownership and transaction rules remain authoritative.

## Execution boundary

The `ExecutionDriver` is still a contract, not a container launcher. Production wiring must adapt the existing OpenClaw sandbox backends and preserve their admission, mount-validation, lifecycle and cleanup checks. Do not implement a second Docker/Podman control plane.

No Gateway API route, approval UI, skill-management UI, desktop computer-use client or autonomous skill activation is enabled by this package yet. The execution-spec validator is defence-in-depth, not a substitute for the existing sandbox boundary or a complete security policy.
