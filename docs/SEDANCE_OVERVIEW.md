# SEDANCE — What It Is and How It Works

SEDANCE is NOVARIS AI's agent-platform layer built on top of OpenClaw. It is not a replacement for OpenClaw and it is not a second agent runtime. OpenClaw remains responsible for the Gateway, model/agent loop, tools, process supervision, sandboxing and existing approval controls.

SEDANCE adds the durable platform capabilities around that runtime:

- **Tasks:** persistent runs with states, ownership, idempotency, event history, worker leases, cancellation and approval state.
- **Skills:** a governed lifecycle for proposing, reviewing, testing, approving, activating and revoking skills.
- **Execution coordination:** a worker claims a task, validates its execution specification, delegates to an injected OpenClaw execution driver, renews its lease and records the outcome.
- **Shared persistence:** task and skill records are stored through OpenClaw's existing admitted SQLite/PostgreSQL state database. SEDANCE does not create a second database.

## How a task should flow

1. An authenticated caller creates a task with an owner, agent and idempotency key.
2. SEDANCE stores the task and its first event durably.
3. A worker claims the task and receives a time-bounded lease with a fencing token.
4. The execution specification is checked for valid command, work directory, image, mounts, environment, network policy and resource limits.
5. The worker delegates execution to the OpenClaw exec tool instance created for that admitted agent/session. OpenClaw remains in charge of sandbox routing, command policy, approvals, environment handling and process supervision.
6. The worker renews its lease while the task runs. If it loses the lease, it stops and cannot commit a stale result.
7. SEDANCE records success, failure or cancellation and keeps the event history.

## What is implemented in the current runtime PR

- Durable task and skill contracts and engines.
- Persistent task and skill adapters over OpenClaw's shared-state database.
- Task lease renewal, recovery and fencing.
- Execution-spec validation and an execution coordinator.
- An adapter that delegates to an already-created OpenClaw exec tool.
- Unit tests covering the runtime, persistence and adapter paths.

## What is not wired yet

The current PR is a runtime foundation, not a complete user-facing SEDANCE product. It does not yet expose Gateway task endpoints, a task/approval dashboard, a skill-management UI, or a desktop/mobile computer-use client.

The execution adapter also deliberately requires its caller to provide an admission verifier for the exact active agent/session and its sandbox. That verifier and Gateway construction point must be integrated against the real runtime context before execution is enabled for users. An OpenClaw approval-pending result is currently rejected rather than treated as a completed command; a proper approval-resume bridge must be added before SEDANCE can resume such tasks.

## Design rules

1. Keep one Gateway and one agent loop: OpenClaw.
2. Never bypass OpenClaw's existing sandbox, command policy, approval or process-supervision path.
3. Bind task reads, writes, approvals and cancellation to the authenticated owner and agent.
4. Treat worker leases and fencing tokens as mandatory concurrency controls.
5. Keep skills inactive until review and test evidence are recorded.
6. Fail closed when the runtime cannot prove that a requested execution capability is admitted.
7. Do not claim that a feature is live until the Gateway integration and its tests are complete.

## Current maturity

**Runtime foundation / integration in progress.** The current pull request is open and must pass repository CI, typecheck and build checks before merge. It is not yet a deployed SEDANCE service.

## Android Live View foundation

The Android client now has a consent-based MediaProjection capture path:

- A user starts sharing from Settings → Phone Capabilities → Live View.
- Android's own screen-sharing consent prompt is required for every session.
- A foreground service captures at a bounded rate, downsizes frames, JPEG-encodes them, and publishes them through an in-process frame bus.
- A visible ongoing notification provides a Stop action; Android's system stop callback also releases capture resources.
- The settings screen displays a live local preview while the session is active.
- Frames are not written to disk by this capture service; the in-process bus uses a one-frame drop-oldest buffer.

**Current integration boundary:** the Android frame bus has a separate in-app approval gate for forwarding to the paired Gateway. Approved frames are sent as `node.liveview.frame` events at a bounded rate of up to 4 frames per second (250 ms interval; maximum 180 KiB per JPEG), with `node.liveview.status` start/stop events. Stopping MediaProjection automatically revokes the sharing approval. The Gateway accepts frames only from the exact currently paired node connection, validates frame metadata and JPEG/base64 size, enforces monotonic sequence numbers and a 200 ms minimum interval, and keeps only the latest frame in a bounded in-memory session (no disk persistence; idle sessions expire). Each accepted frame is emitted as a session-scoped `node.liveview.preview.frame` event for a future web/desktop viewer; slow subscribers may drop frames rather than accumulating an unbounded queue. Accepted frames are also passed to OpenClaw's existing media-understanding runtime using the configured image capability/model selection. AI interpretation remains deliberately separate from preview transport: it allows one in-flight image-understanding request per paired connection and starts at most once every 2.5 seconds; frames arriving while busy are dropped. Each successful observation is supplied as bounded temporal context to the next analysis in that same Live View session, so the model can distinguish screen transitions and changes. The temporal observation cache is bounded and reset when a session starts or stops. This is sampled screen-state analysis, not full-rate video-model inference. Each JPEG is staged in a private temporary directory with restrictive permissions and removed in a `finally` cleanup. A concise `node.liveview.observation` Gateway event is delivered only to subscribers of that node's session, and only if the paired session is still active. The web/desktop live preview player is not yet implemented; observations are not yet injected into an active user task, and no AI-driven Android action path is connected. Screen capture remains subject to Android's secure-window and app capture restrictions.
