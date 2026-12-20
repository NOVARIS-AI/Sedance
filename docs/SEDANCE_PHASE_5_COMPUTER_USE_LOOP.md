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

## Modules

- `cua-adapter.ts`: perceiver/executor over `computer.act` (`get_window_state`, click, type, key, scroll, wait); expired refs map to `stale_ref`. Drag and navigate are not mapped yet.
- `android-adapter.ts`: perceiver/executor over the accessibility snapshot (activate, setText, scroll, global Back/Home/Recents/Notifications). Op names mirror the Kotlin `MobileUiAction` types; bind `invoke` to the real gateway node commands.
- `safety.ts`: sensitive-action classifier, kill switch (stop, Esc twice within 1s, user takeover) and review pause before approval.
- `live-frames.ts`: serves pushed live frames when fresh, otherwise falls back to a normal observation.
- `overlay.ts`: typed overlay messages (text, circle, clear) and a pointer helper; a native overlay window must consume the sink.
- `llm-planner.ts`: model-agnostic planner. It takes a `complete({system,user})` function, parses one JSON action, retries once on invalid output, then fails safely.
- `run-computer-goal.ts`: composes planner, adapters, sensitive-action approval with review pause, overlay pointing and kill switch into one call.
- `runtime-llm.ts`: binds the plugin runtime `llm.complete` to the planner's `complete` function.
- `voice.ts`: transcript-stream session with barge-in and "stop"; the transcript source (for example Pipecat) is external.

## Status

- 19 unit tests with fakes pass (run under a vitest stand-in; not yet run in the repo's own vitest setup or type-checked).
- Not yet done: gateway registration (needs the repo's tool/admission-grant plumbing and a real build), a bound model `complete` function, a real video-frame source, native overlay windows, hotkey capture for the kill switch, the Pipecat voice server, and tests on real devices.
- Full control still depends on OS permissions and accessibility interfaces; unsupported apps must fail visibly.
