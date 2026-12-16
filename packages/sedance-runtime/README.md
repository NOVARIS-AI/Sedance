# @sedance/runtime

SEDANCE-owned task, skill-governance and execution contracts informed by the comparative review of Hermes Agent, NanoClaw and ZeroClaw. The package deliberately does not embed a second agent loop or Gateway.

## Included

- Task lifecycle service with idempotent creation, optimistic concurrency, approval gates, pause/resume, cancellation and terminal results.
- Worker leases with bounded renewal, expiry recovery and opaque fencing tokens. Renewal, completion and failure are accepted only from the current worker with a live token.
- Governed skill lifecycle: proposal, review, test evidence, approval, activation, rejection and revocation.
- Execution-driver contract and validation for bounded resource limits, explicit mount targets, opaque credential references, non-secret environment variables and explicit network policy.\n- Execution coordinator that claims durable tasks, validates task ownership/spec identity, renews worker leases, streams driver events to an optional observer, records terminal outcomes and cancels active drivers.

## Production persistence

`src/infra/sedance-state-store.ts` implements the TaskStore and SkillStore interfaces over OpenClaw's admitted shared-state database. It uses the managed state transaction boundary and the existing first-use schema helper; it does not open a second database or add a database dependency.

Task creation uses the database uniqueness constraint on owner plus idempotency key. Task state compare-and-set, lease-token/expiry fencing and event append execute in one transaction. A failed compare-and-set does not append an event, and an event-append failure rolls back the task update. Skill proposal changes use version/state compare-and-set.

`src/infra/sedance-runtime.ts` assembles TaskEngine and SkillGovernance over these persistent stores. Gateway integration can use `createOpenClawSedanceRuntimeWithExecTool` with an `exec` tool already constructed for the admitted agent/session, a worker identity, and an `assertSpecAdmitted` verifier. This keeps the existing OpenClaw exec path in charge of command execution.

The state schema owns the SEDANCE task/event/skill tables and their first-use indexes. Existing SQLite and PostgreSQL state-database admission, ownership and transaction rules remain authoritative.

## Execution boundary

Each `ExecutionSpec` includes an explicit command. The driver passes that command to the existing OpenClaw `exec` tool as a foreground, awaited operation; it does not call `runShellCommand`, Docker or Podman directly.\n\nThe `ExecutionCoordinator` is orchestration. `src/infra/sedance-openclaw-exec-driver.ts` now adapts it to an already-created OpenClaw `exec` tool, so OpenClaw retains its session-bound sandbox routing, command approvals, environment sanitation, process supervision and cancellation. The adapter requires an `assertSpecAdmitted` callback to prove that the requested image, mounts and network policy are already covered by the admitted sandbox; it fails closed if that check fails or if an OpenClaw command approval is still pending. It does not launch containers or shells directly. Credential references must be resolved by the admitted session before this adapter is called. The caller must construct the `exec` tool for the same agent/session and make `assertSpecAdmitted` verify that it is sandbox-required and that the image, mount references and network policy are no broader than the sandbox already admitted. The adapter intentionally rejects unresolved credential references and approval-pending results rather than bypassing either gate.

No Gateway API route, approval UI, skill-management UI, desktop computer-use client or autonomous skill activation is enabled by this package yet. The execution-spec validator is defence-in-depth, not a substitute for the existing sandbox boundary or a complete security policy.
