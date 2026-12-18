# SEDANCE — Phase 5 General-Purpose Computer-Use Loop

Date: 2026-12-18
Module: `src/sedance/computer-use-loop/`

## Purpose

Adds the missing control loop above the existing platform drivers (`cua-computer` on desktop, the Android accessibility service). It is app-agnostic: no application-specific logic, coordinates or scripts.

## Loop

Observe → plan → (approval) → act → re-observe → verify → adapt.

- **Perceiver** returns the current UI as structured elements (role, label, value, ref). Platform adapters implement it.
- **Planner** (the model) picks the next action from the goal, observation and history, and may state an expectation (element appears or disappears, screen changed).
- **Executor** performs the action through the platform driver and reports `stale_ref` when element references no longer apply.
- **Verifier** checks the expectation against the next observation; with no expectation it checks that the screen changed.
- **Adaptation:** stale references trigger re-observation and a replan hint; failed or unverified actions feed a hint back to the planner; repeated stale results or no visible progress end the run.
- **Approval:** `requiresApproval` and `approve` pause sensitive actions; without an approver they are denied.
- Limits: `maxSteps` (40), `maxStaleRetries` (3), `maxNoProgress` (3), plus `AbortSignal`.

## Status

- Implemented and unit-tested with scripted fakes (5 cases: verify, stale retry, no-progress stop, approval denial, step limit).
- Not yet wired to a real driver. Next steps: a `cua-computer` perceiver/executor adapter, an Android adapter, and a model-backed planner.
- Full control still depends on OS permissions and accessibility interfaces; unsupported apps must fail visibly.
