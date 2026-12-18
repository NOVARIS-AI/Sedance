# SEDANCE goal-driven computer use

SEDANCE's desktop computer-use architecture is designed around user goals rather than fixed coordinate scripts. A request such as "edit this clip in CapCut into a vertical short with captions" is handled as a repeated observe, decide, act, and verify loop.

## Runtime path

`user goal -> multimodal planner -> fresh window observation -> one grounded UI action -> safety policy -> desktop driver -> fresh observation`

- The planner receives the goal, current screenshot, accessibility elements, and the previous action result. It returns one next action at a time.
- The orchestrator re-observes after each action. It does not execute a long coordinate script generated from an old screenshot.
- The CUA Driver adapter reads a window accessibility tree and screenshot together. It prefers an exact accessibility element token and falls back to screenshot pixels for custom-rendered surfaces.
- The native driver is responsible for platform-specific delivery and reporting whether background delivery is supported.
- The existing `ComputerSession` remains the authority for action review, approval, cancellation, and human takeover.

## Cursor modes

- `hidden`: no agent cursor is shown; semantic accessibility actions and supported background input still work.
- `visible`: the CUA Driver's independent cursor overlay is enabled and moved to the current grounded target.
- The cursor is a supervision aid, not an input device. Hiding it does not disable computer use.

## App understanding

SEDANCE must not assume that a button is in a fixed location because an app is called CapCut. For each window it should:
1. Read the app/window identity and available accessibility roles, labels, values, actions, and bounds.
2. Cross-check the screenshot, especially for timelines, canvas surfaces, icons without labels, and custom-rendered controls.
3. Select an element token where available; otherwise select a pixel region from that exact screenshot.
4. Execute one action, then capture a new snapshot and check whether the expected state changed.
5. If the control cannot be identified confidently, ask for clarification instead of clicking a guess.

For video editing, the planner can break a request into stages such as importing the supplied clip, inspecting the timeline, setting the canvas aspect ratio, trimming/splitting, adding captions, adjusting text placement, previewing, and exporting. The exact controls and available operations must be discovered from the running app and the supplied media; this document does not claim a complete CapCut editing workflow is already operational.

## Safety and control

- Every target is bound to the snapshot that produced it. Stale tokens and out-of-bounds pixel coordinates are rejected.
- Each action passes through the configured SEDANCE safety policy. Publishing, deleting, purchasing, changing accounts, granting permissions, and similar consequential actions should require explicit approval.
- User takeover cancels queued/active agent work through the existing computer session.
- Desktop access requires an explicitly installed and authorized host driver. No permission bypass, hidden capture, or unattended control is implemented here.

## Current implementation boundary

Implemented on the SEDANCE feature branch:
- Goal-driven one-step-at-a-time orchestration contract.
- Optional hidden/visible cursor policy.
- Snapshot-bound accessibility/pixel targets and stale-target rejection.
- CUA Driver adapter contract for window observation, accessibility-first actions, background delivery, hotkeys, scrolling, dragging, and cursor overlay.
- Tests covering orchestration, stale targets, cursor independence, and background action routing.

Still required before calling this end-to-end computer use:
- A concrete CUA Driver client transport and desktop-host installation/supervision for Windows, macOS, and Linux.
- A multimodal planner wired into the live SEDANCE agent/tool loop.
- An app/task-specific verification layer (for example, confirm a clip exists on the timeline, caption track is present, and export completed).
- Real desktop integration tests against supported applications and OS versions.

Screen Relay remains a separate video-stream/input compatibility path. Its ordinary input endpoint may move the host OS pointer; it is not a substitute for CUA Driver's native independent cursor and window-scoped background delivery.
