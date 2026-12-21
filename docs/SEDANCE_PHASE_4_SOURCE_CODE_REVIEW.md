# SEDANCE — Phase 4 Source-Code Review: Hermes, NanoClaw & ZeroClaw

**Date:** 2026-12-16  
**Target:** `NOVARIS-AI/Sedance`  
**Purpose:** Inspect the three selected agent projects at repository/source level and decide what SEDANCE should adopt, how to integrate it, and what should remain separate.

## Executive decision

Keep OpenClaw as SEDANCE's primary Gateway, channel, session, tool and companion-device runtime. Do not merge Hermes, NanoClaw and ZeroClaw wholesale. They solve overlapping but different problems, and each brings a different implementation language/runtime and trust model.

The source review supports three targeted improvements:

1. **NanoClaw-inspired execution isolation:** define a SEDANCE-owned execution-driver contract so untrusted or high-risk work can run in a separately isolated worker with explicit mounts, resource limits and credential brokering.

2. **ZeroClaw-inspired durable task engine:** strengthen long-running task state, approvals, retries, idempotency, cancellation, audit events and resumability using SEDANCE's existing persistence/Gateway conventions.

3. **Hermes-inspired governed skill learning:** let agents propose reusable skills from successful work, but require review, tests, permission checks, versioning and rollback before activation.

These should be SEDANCE-owned interfaces and implementations, not three imported agent loops.

## Repositories and evidence inspected

### Hermes Agent

- Repository: <https://github.com/NousResearch/hermes-agent>

- Licence declared in README and package metadata: MIT.

- Inspected: README, `pyproject.toml`, and `hermes_cli/main.py`.

- The README documents a persistent memory/session-search system, agent-created and improved skills, cron delivery, isolated subagents, MCP, multiple terminal backends and messaging gateway.

- The Python package manifest uses a constrained Python range (`>=3.11,<3.15`) and explains a deliberate exact-pin policy for core dependencies to reduce supply-chain drift. Optional/provider-specific packages are kept out of the universal dependency set.

- The CLI entrypoint includes startup recovery and watchdog logic; it is not a small drop-in library.

**Adopt:**

- Skill lifecycle as a product capability: proposed → reviewed → tested → approved → active → deprecated/revoked.

- Skill provenance: source task, author/agent, version, supported runtime, permissions, tests and review record.

- Cross-session recall with scoped search and user-visible controls.

- Per-subagent model/provider selection, budgets, timeouts, concurrency limits and permission inheritance.

- Dependency discipline: pinned versions, lockfile review, optional dependencies isolated from the core.

**Do not import wholesale:**

- The Hermes Python CLI, gateway and independent agent loop. SEDANCE already has an OpenClaw runtime and a large TypeScript extension ecosystem. Running a second default agent loop would duplicate routing, sessions, tools and policy.

- Do not allow an agent to silently modify active skills or grant itself new permissions.

### NanoClaw

- Canonical repository: <https://github.com/nanocoai/nanoclaw>

- Licence shown by the repository: MIT.

- Inspected: README, `package.json`, `src/index.ts`, `src/container-runner.ts`, and `container/agent-runner/src/index.ts`.

- The current manifest identifies NanoClaw 2026.11.0, Node >=22, pnpm, TypeScript, SQLite and Vitest.

- The host entrypoint is a thin orchestrator: initialize the database and migrations, load channel adapters, start delivery and lifecycle services, then route inbound messages.

- `container-runner.ts` composes a resolved session specification and delegates runtime-specific behavior to a SessionDriver. It keeps mount composition, environment composition, restart ordering and lifecycle policy outside the concrete driver.

- The agent runner executes inside the container. Its documented mount layout distinguishes mailbox state, agent instructions/configuration, read-only shared source/skills and writable agent state. The runner obtains provider configuration through a provider contract.

- NanoClaw documents a credential-gateway pattern so raw provider keys remain outside agent containers. Its README also warns that values passed directly to MCP server environment configuration may be readable by the agent.

**Adopt:**

- A SEDANCE execution-driver interface rather than hard-coding one container runtime.

- A typed execution specification: agent/run identity, image/runtime, read-only and read-write mounts, environment allowlist, resource limits, network policy, timeout and cancellation handle.

- Separate host control plane from worker execution plane.

- Per-agent workspace and mailbox boundaries; read-only mounts for shared instructions and tools wherever possible.

- Credential broker/proxy so workers receive scoped, short-lived access instead of broad raw provider secrets.

- Driver contract tests for start, stream events, stop, crash recovery, orphan detection and cleanup.

**Do not import wholesale:**

- NanoClaw's channel host, database schema, polling loop or default agent harness. OpenClaw already owns these concerns in SEDANCE.

- Do not assume a container alone guarantees complete isolation. Mounts, Linux capabilities, network egress, host sockets, resource limits and secrets all need explicit policy. A browser URL allowlist alone is not a network sandbox.

### ZeroClaw

- Repository: <https://github.com/zeroclaw-labs/zeroclaw>

- Workspace licence: MIT OR Apache-2.0.

- Inspected: README, root `Cargo.toml`, `crates/zeroclaw-runtime/src/lib.rs`, `crates/zeroclaw-runtime/src/sop/mod.rs`, `crates/zeroclaw-runtime/src/sop/engine.rs`, and `crates/zeroclaw-security/src/lib.rs`.

- It is a Rust workspace (edition 2024, Rust 1.96 minimum in the inspected manifest) split into dedicated crates for runtime, providers, memory, channels, tools, security, observability, configuration, plugins, gateway and SOP graph execution.

- Its runtime exports distinct agent, identity, control-plane, cron, plugin, skills, SOP and subagent modules.

- Its SOP engine has a dedicated capability registry, approval broker, run store abstraction, run lifecycle, metrics and run-change notification. The inspected code explicitly discusses keeping execution claims when a parked approval/pause snapshot cannot yet be durably persisted, and uses delivery idempotency to coalesce duplicate dispatches.

- Its security crate documents OS sandbox backends, tool approval, tamper-evident audit logging, authentication/principal resolution, external-content framing, policy and emergency-stop functionality.

- The README describes supervised defaults, tool approvals, workspace boundaries, OS-level sandbox options, provider/channel adapters, hardware support and an HTTP/WebSocket gateway.

**Adopt:**

- Durable task lifecycle and persisted run-store contract.

- Explicit run states including queued, running, waiting-for-approval, paused, succeeded, failed and cancelled.

- Idempotency keys for inbound deliveries and side-effecting steps.

- Claim/lease semantics so two workers cannot execute the same run concurrently.

- Approval broker with clear actor, scope, decision, expiry and audit record.

- Capability registry that exposes what a task may call, not merely what tools happen to be installed.

- Structured observability and tamper-evident audit events, with secrets and sensitive payloads redacted.

**Do not import wholesale:**

- The complete Rust runtime/workspace as SEDANCE's primary engine. It would introduce a second Gateway, provider system, channel system, memory system and agent loop, while duplicating OpenClaw.

- A Rust worker may be justified later for a narrowly defined performance or isolation requirement, but only behind a stable service/driver protocol and a measured benchmark.

## Existing SEDANCE capabilities to reuse first

The Phase 2 inventory already records OpenClaw capabilities for provider integrations, browser automation, MCP client/server and relay support, memory backends (Memory Core, LanceDB and Memory Wiki), scheduling/automations, Android/iOS companion nodes, observability exporters, SecretRef/Vault integration and documented sandbox backends.

Therefore, do not add another provider catalogue, browser engine, memory database, scheduler or MCP framework just because one of the three projects has one. First test the existing SEDANCE implementation against the acceptance criteria below.

## Recommended integration architecture

```
SEDANCE clients (Android / iOS / Web / Desktop)
                    |
             OpenClaw Gateway
                    |
       SEDANCE identity + policy layer
                    |
       Capability registry / approvals
          /          |           \
   Agent tools   Durable tasks   Memory contract
                    |
             Execution drivers
              /           \
       trusted local     isolated worker
                           |
                scoped mounts + credential broker
```

- OpenClaw remains the single user-facing runtime and source of channel/session truth.

- SEDANCE owns identity, capability policy, approval records and user-facing task state.

- Existing OpenClaw memory backends remain the first implementations behind a single SEDANCE memory contract.

- External workers receive a narrow task envelope and return structured events/results; they do not become another chat Gateway.

- Skill proposals are stored separately from active skills and cannot execute until approved.

## Implementation sequence

### P0 — Define contracts and tests before importing source

1. Inspect the exact existing OpenClaw task, scheduler, approval, sandbox, plugin and memory APIs in the SEDANCE checkout.

2. Define a typed `ExecutionDriver` contract and a no-op/test driver. Do not select Docker, Podman or a hosted worker until deployment constraints and existing backends are verified.

3. Define a durable `TaskRun` record and event model using existing SEDANCE persistence conventions. Include owner, agent, task ID, state, step, idempotency key, lease, timestamps, approval reference, cancellation and redacted result metadata.

4. Define a `SkillProposal` record with provenance, permissions, tests, version, reviewer and activation status.

5. Add contract tests for ownership isolation, duplicate delivery, approval gating, cancellation, resume after restart, driver crash and skill rollback.

### P1 — Implement the smallest useful vertical slices

1. Add durable task state around one existing long-running operation; prove pause/resume and duplicate-delivery safety.

2. Add a worker-driver adapter for one isolated task type; enforce explicit mounts, resource ceilings, timeout, network policy and credential brokering.

3. Add skill proposal/review UI and lifecycle, initially without autonomous activation.

4. Add scoped memory inspection/export controls using the current selected backend; do not switch default memory engines during this work.

### P2 — Benchmark before adding external runtimes

- Compare existing browser tasks against Browser Use only if the built-in browser fails.

- Compare current memory backends against Hermes/Letta-style recall requirements before adding another memory service.

- Consider a separate ZeroClaw worker only if its SOP/security components provide a measured benefit that cannot be achieved with SEDANCE's own contracts.

- Keep each external project pinned to a reviewed release/commit, with licence notices, dependency audit, SBOM, upgrade owner and rollback plan.

## Acceptance criteria

- Restarting SEDANCE does not lose a persisted task or duplicate its external side effects.

- A task waiting for approval cannot execute the gated action before approval.

- Cancelling a task stops the worker and records a terminal event.

- Two workers cannot claim the same active run concurrently.

- One user's worker cannot read another user's files, memory or credentials.

- Workers receive only declared mounts and scoped credentials; no unrestricted host socket or host filesystem access.

- Skill proposals cannot activate or expand permissions without review.

- Every external capability has a declared owner, permission set, version, health status and audit trail.

- Tests cover success, timeout, crash, retry, cancellation, denied approval and recovery.

## Scope and verification limits

This is a source-informed architecture review, not a full security audit or performance benchmark. The inspected files do not establish that any project is safe for every deployment. No third-party source was copied into SEDANCE, no dependency was added, no repository clone was created, and no build or runtime test was run as part of this review. The next code change should follow the P0 contract/test work after the existing SEDANCE implementation points are inspected.
