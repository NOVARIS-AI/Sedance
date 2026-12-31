# SEDANCE roadmap status

Reference plan: the 18-stage core roadmap below extends the existing 12-stage core plan. It does not replace the earlier 14-stage ecosystem plan or the separate Stage 15 ARTEMIS/MCP execution track.

## Roadmap continuity

- Core stages 1–12 retain their original numbering and scope.
- Core stages 13–18 are the additional overlay, annotation, voice/control, safety, native-app and release-verification stages.
- The separate ecosystem tracker still has its own Stage 15 — ARTEMIS/MCP execution integration. It is not Core Stage 15.
- PR #12 supplies part of Core Stages 4, 8 and 9. PR #13 supplies shared device-session logic for Core Stage 11. Both remain open and unmerged in this branch lineage.
- A source file or unit test is not proof of a complete stage. Runtime registration, host integration, required CI and real-device acceptance are separate gates.

| Core stage | Scope | Current status | Remaining acceptance gate |
| --- | --- | --- | --- |
| 1 | Audit and preserve existing architecture | Partial | Reconcile all open PR ancestry, verify existing engines are registered, and run integration tests. |
| 2 | Skydive-inspired interaction surface | Partial | Connect compact overlay, real live screen, cursor and interruption controls end-to-end. |
| 3 | Transparent Whiteboard foundation | Partial | Replace inline-only widget presentation with a native transparent desktop surface and shared session lifecycle. |
| 4 | Whiteboard rendering engine | Partial | Add interactive rich 2D/3D scenes, simulations, documents and presentations; preserve real-app routing. |
| 5 | Intelligent task routing | Library | Register router in the live agent tool loop and test direct-Whiteboard, app, and mixed-task decisions. |
| 6 | Browser and desktop interaction | Partial | Verify browser/desktop host transport, approval prompts, stale-target handling and real app workflows. |
| 7 | Agentic Hub integration | Partial | Reconcile PR #11 and the earlier Hub PR chain, prove live dispatch and cooperative task execution. |
| 8 | Arial 3D generation | Partial | Validate PR #12 CI/provider integration; add video-frame ingest and Avatar Studio workflow. |
| 9 | Arial rigging, animation and voice | Partial | Add persistent avatar renderer, editable features, facial expression/blend-shape and voice-reactive animation. |
| 10 | Customisation studio | Library | Build persistent UI/storage and connect validated settings to the active presentation layer. |
| 11 | Unified Android and desktop sessions | Partial — host bridge connected | Added a device-host bridge that routes validated Android/desktop requests into the existing shared observation/action loop and carries cancellation through. Native transport resolution, gateway registration and real host smoke tests remain. |
| 12 | Integration, performance and reliability | Partial | Complete CI, end-to-end tests, performance budgets and device acceptance. |
| 13 | Native floating overlay window | Not started | Implement a transparent always-on-top host window, drag/reposition, focus behaviour and OS lifecycle on supported desktop platforms. |
| 14 | Live annotation and AI cursor | Partial | Added and exported a validated host coordinate adapter plus coordinate mapping tests; native display/window geometry feed, cursor transport and real DPI/device verification remain. |
| 15 | Voice and command controls | Partial | Existing transcript consumer plus new shared task-state controller; native microphone capture, transcription transport and UI wiring remain. |
| 16 | Emergency stop and interruption | Partial | Shared stop/stop-all and double-Escape controller now feeds the device-host bridge AbortSignal into the existing device loop. Native global shortcut binding and cancellation coverage for every subprocess/device queue remain. |
| 17 | Complete Android and desktop applications | Partial — launch gate added | Added a shared fail-closed platform readiness evaluator and tests for app install, host connection, explicit consent, screen/control permissions, Android pairing and desktop window selection. Native Android/desktop app shells, OS permission prompts and packaging remain outside this source module. |
| 18 | Final integration and release QA | Partial — release gate added | Added a machine-readable release gate evaluator and tests. Actual CI, security, accessibility, performance, network recovery and real Android/desktop smoke results are still required; no release is approved by an unrun gate. |

## New implementation work on the stages 13–18 branch\n\n- `src/sedance/computer-use-loop/overlay-host.ts`: maps observed-window bounds to physical display coordinates and fails closed on invalid geometry.\n- `src/sedance/computer-use-loop/overlay-host.test.ts`: coordinate scaling, clipping, invalid bounds and missing geometry tests.\n- `src/sedance/computer-use-loop/task-controller.ts`: shared session lifecycle, pause/resume, stop and stop-all cancellation controller.\n- `src/sedance/computer-use-loop/task-controller.test.ts`: lifecycle, cancellation, restart and immutable snapshot tests.\n\nThese modules are reusable foundations; they are not yet connected to a native overlay window, global host shortcut or microphone capture.\n- `src/sedance/computer-use-loop/device-host-bridge.ts`: routes approved host requests into `runSedanceDeviceGoal`, resolves the real platform transport through a host-supplied resolver, rejects platform mismatches and propagates stop signals.\n- `src/sedance/computer-use-loop/device-host-bridge.test.ts`: verifies blocked requests never resolve a transport, mismatched platform transports are rejected and validated request context reaches the host resolver.

- `src/sedance/platform-readiness.ts`: fail-closed Android/desktop launch readiness checks; native shells must supply actual permission and pairing state.
- `src/sedance/platform-readiness.test.ts`: verifies explicit consent, screen/control permissions, Android pairing and desktop window selection.
- `src/sedance/release-qa.ts`: release evaluator that blocks unless every required test, security, accessibility and real-device gate explicitly passes.
- `src/sedance/release-qa.test.ts`: verifies missing, failed and fully passed release-gate reports.
- `src/sedance/computer-use-loop/host-runtime-bridge.ts`: dispatches host tasks only after platform readiness checks; shares the task controller and propagates AbortSignal cancellation.
- `src/sedance/computer-use-loop/host-runtime-bridge.test.ts`: verifies permission-denied dispatch, successful completion, cancellation propagation and blank-goal rejection.\n\n## Existing implementation references

- Arial generation and authenticated local GLB previews: PR #12.
- Shared Android/desktop planning and verification loop: PR #13.
- Agentic Hub, Live View and DeskDive runtime work: PR #11 and related earlier PRs.
- Computer-use overlay annotation and voice-session contracts: `src/sedance/computer-use-loop`.

## Completion rule

Do not mark a stage complete solely because a contract, mock, UI component or unit test exists. Each stage must have: (1) registered product code, (2) automated tests, (3) host/runtime integration, (4) documented permission and failure behaviour, and (5) a real runtime/device smoke test wherever the stage touches a device, window, microphone, overlay or provider.

Whiteboard currently remains an inline session widget with in-memory board state; on-screen edits are not yet synchronized back to the agent. The device-session module now has a host-bridge integration path, but still needs live gateway registration and an actual paired-device/desktop transport resolver from the native hosts.


### Live annotation freshness guard

The overlay annotation protocol now carries the source observation ID for target circles. The physical overlay adapter compares that ID with the host's current window geometry and drops stale annotations rather than drawing a target from an earlier frame over a newer screen. The native host must update geometry and observation identity together for each captured frame. This protects coordinate correctness; it does not replace the still-required native overlay window or live frame transport.


### Voice command routing and cancellation

- `src/sedance/computer-use-loop/voice.ts` now ignores interim/blank transcripts, normalises final transcript whitespace, and recognises explicit stop phrases without dispatching them as task goals.
- A new final command aborts the previous command before dispatch, so redirected intent does not leave two voice tasks running concurrently.
- Synchronous host-adapter exceptions and rejected task promises are contained so transcript processing can continue.
- `src/sedance/computer-use-loop/voice.test.ts` covers interim/blank input, superseding commands, stop phrases, synchronous adapter failure and draining outstanding tasks when the transcript stream closes.

This is the shared transcript-routing layer only. Native microphone capture, speech recognition transport, live gateway registration and real Android/desktop audio smoke tests remain required before Core Stage 15 can be marked complete.


### Existing Live View and desktop streaming work (separate PR)

PR #11 contains a Live View panel at `ui/src/pages/devices/view-live-view.tsx`, a native node-event frame/observation listener, and an optional authenticated Screen Relay adapter for desktop H.264 streaming and input. The Live View panel now rejects observations without an exact active-node match and marks its last frame stale after five seconds without a newer frame. These capabilities remain on PR #11's separate branch and are not yet merged into this PR's branch lineage. They require a paired Android node or configured Screen Relay desktop host, explicit screen-sharing consent, and real host smoke tests. Do not describe Live View as universally operational until those checks pass.
