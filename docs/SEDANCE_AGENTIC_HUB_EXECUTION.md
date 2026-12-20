# Native Agentic Hub execution coordinator

`executeAgenticHubPlan` is the host-side execution loop for a validated plan. It requires three injected adapters:

1. `spawnNative`: call the already-authorized OpenClaw `sessions_spawn` tool with the planner's request.
2. `waitForCompletion`: wait through the existing child-run lifecycle; an accepted spawn receipt alone is not completion.
3. `verifyResult`: validate the completed child result and return exactly `true` before dependent work is released.

Tasks run in bounded ready batches. Dependencies are released only after a successful completion and explicit result verification. Any spawn, wait, abort or verification failure stops downstream dispatch and returns blocked task IDs. The coordinator does not bypass gateway authorization, create agents, or grant capabilities.

The host adapter is responsible for preserving the caller's authority context, cancellation signal, child ownership and completion semantics. It must never replace the existing sessions-spawn/agents-wait policy with direct internal function calls.


## Cancellation semantics

An aborted host signal marks active tasks as `cancelled` rather than `failed`. The coordinator returns a `cancelled` plan result and leaves dependent tasks pending/blocked; it never treats partial child output as verified success or releases downstream work after cancellation. The host remains responsible for cancelling or reconciling any accepted native child run through the existing authorized lifecycle API.
