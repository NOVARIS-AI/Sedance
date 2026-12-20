# SEDANCE native sub-agent orchestration

This phase adds a bounded dependency-graph executor around OpenClaw's native sub-agent lifecycle.

## Execution contract

The host must provide `executeAgent` backed by the existing `sessions_spawn` collector flow and `agents_wait` completion API. Each call must return only after the child reaches a terminal state, with `{ status: "completed", result, runId }` on success. Do not implement a second process launcher or poll loop.

The host also provides `verifyResult`; a child answer is not accepted until this independent verifier returns `{ ok: true }`.

## Controls

- Up to 64 tasks per plan and 8 concurrent workers (default 3).
- DAG dependencies; cycles and unknown dependencies fail before any child is spawned.
- Each agent definition must have a current hash-bound approval in the separate governance state.
- Each task receives a host-authored prompt and an explicit 1–12 tool allowlist. Imported Markdown is never evaluated or used as an executable system prompt.
- Broad/high-impact tool names are denied by default; device/computer control is not delegated through this path.
- Child results are bounded to 24,000 characters and passed only to declared dependants.
- Failed tasks block their dependants while independent branches can finish.
- The executor reports partial/failed outcomes honestly; verification failures never become successful results.

## Native runtime integration boundary

The orchestrator deliberately accepts an adapter instead of directly constructing tools. The adapter must invoke the existing OpenClaw `sessions_spawn` tool with collector semantics, await those run IDs through `agents_wait`, preserve the caller's session ownership and abort signal, and return the terminal result. It must not bypass delegated-tool policy, session ownership checks, sandbox settings, spawn-depth limits or swarm admission. Tool allowlists must come from trusted host policy, not imported agent definitions.

Skydive / ARTEMIS device actions remain a separate supervised path and require their own explicit device selection and approval. This module does not claim to register a new user-facing tool or automatically activate imported agents.
