# Unified Android and desktop device sessions

Sedance uses one planning and observation loop for supported Android and desktop targets. The platform adapter translates the shared action vocabulary into the existing paired-device or desktop computer transport; it does not create a second device-control runtime.

## Shared session contract

- A target is explicit: a paired Android node, or a selected desktop window.
- Both adapters expose the same observation and execution interfaces to the planner.
- The same goal history, verification, cancellation signal and optional live overlay are used.
- A stale Android or desktop reference is handled by the common loop, which re-observes before retrying.

## Safety boundaries

- Android remains supervised and limited to **one action per user turn**. Every mutating Android action requires explicit approval; a declined or unavailable approval never dispatches the action.
- Desktop keeps a bounded multi-step session. Consequential or unverifiable actions require explicit approval through the caller-provided approval gate.
- External abort and the Sedance kill switch stop the shared session.
- The adapter does not bypass operating-system permissions, Android Accessibility consent, pairing, or the desktop host's own permission checks.

## API

Use `createSedanceDeviceAdapters` when a caller needs the shared adapter contract and its platform policy metadata. Use `runSedanceDeviceGoal` when the caller wants the shared planner/observation/verification loop.

The caller supplies the already-authorized transport function, the model completion function and an approval callback. Secrets and device credentials stay in their existing host-side stores; they are not accepted by this module.

## Verification boundary

Unit tests cover adapter selection, Android per-action approval, the Android one-action cap, desktop routing and declined approvals. They do not prove that a particular Android phone is paired or that a desktop provider is installed. A real Android device/emulator and desktop-host smoke test is still required before Stage 11 can be called complete.
