# Native Agentic Hub execution coordinator

`executeAgenticHubPlan` is the host-side execution loop for a validated plan. It requires three injected adapters:

1. `spawnNative`: call the already-authorized OpenClaw `sessions_spawn` tool with the planner's request.
2. `waitForCompletion`: wait through the existing child-run lifecycle; an accepted spawn receipt alone is not completion.
3. `verifyResult`: validate the completed child result and return exactly `true` before dependent work is released.

Tasks run in bounded ready batches. Dependencies are released only after a successful completion and explicit result verification. Any spawn, wait, abort or verification failure stops downstream dispatch and returns blocked task IDs. The coordinator does not bypass gateway authorization, create agents, or grant capabilities.

The host adapter is responsible for preserving the caller's authority context, cancellation signal, child ownership and completion semantics. It must never replace the existing sessions-spawn/agents-wait policy with direct internal function calls.


## Cancellation semantics

An aborted host signal marks active tasks as `cancelled` rather than `failed`. The coordinator returns a `cancelled` plan result and leaves dependent tasks pending/blocked; it never treats partial child output as verified success or releases downstream work after cancellation. The host remains responsible for cancelling or reconciling any accepted native child run through the existing authorized lifecycle API.


## Native OpenClaw tool bridge

`openclaw-native-adapters.mjs` now provides the concrete adapter implementation for the coordinator. The host supplies `invokeNativeTool` from its active, authorized Gateway tool-dispatch scope; the bridge dispatches `sessions_spawn` with `collect=true`, `sandbox=require`, and `context=isolated`, then collects the returned run ID through `agents_wait` with `awaitResults=true`. It accepts only an explicit `status=done` completion with non-empty result text and no reported error/schema error. If the wait is aborted, the bridge requests cancellation through the existing `subagents` tool action using the same authorized parent scope. The bridge deliberately does not call `spawnSubagentDirect` or other internal spawn functions. The host must preserve the caller's Gateway identity and policy when providing the dispatcher; a generic unauthenticated function is not sufficient.


## Live runtime registration

The native `agentic_hub` tool is now registered from `src/agents/openclaw-tools.ts` when the current session has the native spawn, collector and subagent-control tools. It reuses those exact session-scoped tool instances. The collector call is wrapped with the existing native collector-owner capability for the current parent session; cancellation uses the same parent tool scope. See [the live runtime guide](SEDANCE_AGENTIC_HUB_LIVE_RUNTIME.md) for catalog setup, human review, native-agent mapping and example calls.
