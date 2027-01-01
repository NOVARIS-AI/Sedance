# Core stages 13–18 — implementation and acceptance gates

This document separates implementable shared-runtime work from host capabilities that cannot be simulated in a web-only or unit-test environment.

## Stage 13 — native floating overlay

Required host contract:

- A transparent, always-on-top, click-through-when-idle window with a compact command pill.
- Dragging/repositioning, display/DPI changes, multi-monitor placement, focus/blur and close lifecycle.
- A separate annotation surface that does not steal input from the target application.
- Permission-aware startup and a visible indication when screen access or control is unavailable.

Acceptance: launch the packaged desktop host, open a real target app, keep the overlay visible above it, drag it across displays, and verify that it neither captures unintended input nor hides the user's work.

A web component inside the control UI is not equivalent to this native window and must not be reported as Stage 13 complete.

## Stage 14 — live annotation and AI cursor

Reuse `createOverlayAnnotator` and its typed `OverlayMessage` contract. The host adapter must:

- Map observed-window coordinates to physical display coordinates using window origin, scale factor, DPI and rotation.
- Reject stale observations and out-of-bounds rectangles.
- Render focus rings and labels in a separate overlay layer.
- Drive the independent cursor only when the user enables it; never silently move the user's real pointer.

Acceptance: test at multiple display scales, window positions and resolutions; verify that every annotation encloses the intended target and clears after task completion/cancellation.

## Stage 15 — voice and command controls

The existing `runVoiceSession` helper is a transcript consumer, not a microphone implementation. A host audio adapter must provide permission-aware microphone capture, streaming/final transcripts, device selection, mute state and cancellation. Text and voice must submit to the same task controller. UI state must distinguish listening, planning, acting, awaiting approval, paused, completed, failed and stopped.

Acceptance: exercise microphone denial, device removal, silence, partial transcripts, final transcripts, explicit stop, text fallback and task redirection.

## Stage 16 — emergency stop

The existing kill-switch abstraction and AbortSignal propagation are foundations, not proof of a global emergency stop. The host must bind the configured double-Escape gesture and visible Stop control to one session registry. Cancellation must reach pending approvals, model requests, browser/desktop subprocesses, Android RPC and queued actions. New actions must be rejected after stop.

Acceptance: trigger stop during each asynchronous boundary and verify no later action dispatches. Verify the kill switch remains available even when the overlay loses focus.

## Stage 17 — Android and desktop product surfaces

Keep the shared planner and policy in the Sedance runtime. Android must use the existing explicit pairing, screen-sharing and Accessibility consent paths. Desktop must use a supported CUA host and selected-window permissions. Build/install flows, update handling, permissions and session recovery are platform-specific.

Acceptance: install and launch both products on supported targets, pair Android, connect a desktop host, perform a harmless supervised task, deny an approval, disconnect/reconnect and stop a running task.

## Stage 18 — release QA

Required gates: type-check, lint, unit/integration tests, dependency and secret scan, permission review, accessibility checks, low-memory performance, network loss recovery, stale-target tests, and real Android/desktop smoke tests. Provider-dependent features must be tested with valid credentials in a controlled environment; never commit provider secrets.

## Cross-stage dependencies

- Stage 13 depends on a real desktop host/window lifecycle.
- Stage 14 depends on live screen observations and the native overlay coordinate system.
- Stage 15 depends on the session controller and platform audio permissions.
- Stage 16 depends on every execution adapter exposing cancellation and refusing post-stop dispatch.
- Stage 17 packages the above capabilities; it does not replace the shared runtime.
- Stage 18 is a release gate, not a documentation-only milestone.

## Current honest boundary

The repository contains reusable contracts and partial runtime modules, but this document does not claim the missing native host, microphone transport, complete app surfaces, or device verification have been implemented. Those require the corresponding host source and test environment.
