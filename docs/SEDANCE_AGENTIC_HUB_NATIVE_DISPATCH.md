# Native Agentic Hub dispatch planning

This module is the guarded adapter boundary between approved imported agent definitions and OpenClaw's existing `sessions_spawn` native subagent tool.

## Explicit identity mapping

Imported catalog entries are not runtime identities. An operator must configure a mapping from an exact catalog entry ID to an existing OpenClaw agent ID and set `enabled: true`. Skills cannot be dispatched as agents.

## Plan construction

`buildAgenticHubPlan` validates current hash-bound approval, mapping, task identity, objective size, dependency references, acyclic DAG shape, task count, concurrency and timeout. The planner accepts only task objectives supplied by the caller; it does not execute imported Markdown or inject source files as instructions.

## Native dispatch

`getReadyAgenticHubTasks` emits requests shaped for the existing `sessions_spawn` tool. Each request:

- uses runtime `subagent` and the explicitly mapped native agent ID;
- requires sandboxing and isolated context;
- is a bounded one-shot run with a completion handoff to the parent;
- does not grant additional tools, credentials, network access or workspace roots.

The host must submit these requests through its existing sessions-spawn tool path and enforce the configured native agent's own tool policy. If sandboxing is unavailable, spawn must fail closed. Do not bypass gateway authorization or call the internal spawn implementation directly.

## DAG and results

The helper returns only tasks whose dependencies have succeeded and caps each batch by `maxParallel`. The host records accepted child run IDs, waits through the existing agents_wait/session lifecycle, and marks tasks succeeded only after collecting and validating actual child results. An accepted spawn receipt is not a completed result.

This is a dispatch-planning adapter, not a standalone background service or UI.
