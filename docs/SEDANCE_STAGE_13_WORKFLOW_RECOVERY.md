# SEDANCE Stage 13 — Workflow Verification and Recovery

## Implemented

`src/sedance/workflows/workflow-run-controller.ts` provides a sequential workflow-run state machine with:

- run and step lifecycle states;
- one active step at a time;
- approval-required steps that cannot execute before approval;
- explicit approval denial that cancels the run;
- step attempt counts and retry budgets;
- retries only when the step is explicitly idempotent and the failure is retryable;
- stable idempotency keys across retries;
- terminal cancellation and failure states;
- event history for audit and UI progress.

## Execution contract

```text
Workflow definition
   -> create run
   -> start
   -> begin step
       -> approval required? -> wait -> approve / deny
       -> execute through the owning adapter
       -> verify postcondition
       -> complete / fail
           -> retry only if idempotent + retryable + budget remains
   -> next step
   -> succeeded / failed / cancelled
```

The workflow controller does not itself execute external tools. The orchestrator must route each step through the existing Gateway MCP, computer, browser, mobile, API or media owner and preserve that runtime's permission checks.

## Recovery rules

1. Never automatically repeat a non-idempotent operation after an ambiguous outcome.
2. Keep an idempotency key stable for the same run and step across retry attempts.
3. Re-observe external state before deciding whether a failed operation needs retry or reconciliation.
4. Require approval before protected steps start.
5. Cancellation is terminal and must propagate to the active adapter.
6. Persist event history and state before reporting durable completion.

## Remaining infrastructure

This module is an in-memory state machine. It is not yet a durable workflow engine. Production scheduling requires a persistent store with compare-and-swap/version checks, a worker queue, leases/heartbeats, crash recovery, distributed cancellation and retention controls. Temporal, Inngest, Trigger.dev or a SEDANCE-owned worker can be evaluated behind the same controller contract.

## Stage 13 status

- [x] Sequential workflow run and step state machine.
- [x] Approval-before-execution state.
- [x] Idempotency-aware retry budget.
- [x] Stable idempotency keys and cancellation.
- [x] Unit tests authored for approval, denial, retry, no-retry and cancellation.
- [ ] Durable persistence and worker queue.
- [ ] Adapter execution, postcondition verification and restart recovery.
- [ ] Scheduled/event-triggered execution and real integration tests.
