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

## Live SEDANCE agent tool integration

The feature branch now registers a `desktop_ui` agent tool in the normal OpenClaw tool-construction path. It connects lazily to the official CUA Driver MCP stdio process (`cua-driver mcp`) using the repository's MCP TypeScript SDK dependency. The agent model sees the CUA Driver's returned text, structured accessibility data, and screenshot image blocks in its normal tool loop, then chooses the next tool call. This is the live agent-planner integration: the model plans one action per tool turn and is instructed to re-observe after each mutation.

The tool:

- Discovers the host's available MCP tools and requires `list_windows` and `get_window_state`.

- Uses a stable, per-tool MCP session label and exact `pid` + `window_id` targeting.

- Forces `include_screenshot: true` and `tree_format: "elements"` for window observations.

- Forces background delivery for window actions and carries forward the latest `ui_tree_revision`.

- Initializes the separate agent cursor hidden; the model may explicitly enable it when the user asks.

- Requires a fresh window observation before any mutation.

- Consequential controls detected from the accessibility label, unknown click targets, drag actions and state-changing keyboard shortcuts trigger the real interactive `ask_user` approval immediately before dispatch. If the approval prompt is unavailable or declined, no action is executed. The model cannot approve an action by setting a tool argument.

- Refuses text entry into password, passcode, OTP, verification-code, and recovery-code fields.

- Closes the spawned MCP process through the existing per-run cleanup hook.

Host setup: install and authorize CUA Driver on the desktop machine that runs SEDANCE. Ensure `cua-driver` is on that process's PATH, or set `SEDANCE_CUA_DRIVER_BIN` to the executable path. The tool starts the process only when first called; the app does not silently install the host driver or bypass OS permissions.

This integration makes the live agent tool available, but it is not proof that a CUA Driver host is installed on a user's machine or that CapCut has been tested. Real Windows/macOS/Linux host tests, actual CapCut workflow validation, and a verified build are still required. The model must inspect the running app each time; no CapCut button coordinates are hard-coded.

## Current implementation boundary

Implemented on the SEDANCE feature branch:

- Goal-driven one-step-at-a-time orchestration contract.

- Optional hidden/visible cursor policy.

- Snapshot-bound accessibility/pixel targets and stale-target rejection.

- CUA Driver adapter contract for window observation, accessibility-first actions, background delivery, hotkeys, scrolling, dragging, and cursor overlay.

- Tests covering orchestration, stale targets, cursor independence, and background action routing.

Still required before calling this end-to-end computer use:

- Desktop-host installation/supervision and real CUA Driver execution tests for Windows, macOS, and Linux.

- Actual CapCut workflow validation and app/task-specific verification (for example, confirm a clip exists on the timeline, caption track is present, and export completed).

- An app/task-specific verification layer (for example, confirm a clip exists on the timeline, caption track is present, and export completed).

- Real desktop integration tests against supported applications and OS versions.

Screen Relay remains a separate video-stream/input compatibility path. Its ordinary input endpoint may move the host OS pointer; it is not a substitute for CUA Driver's native independent cursor and window-scoped background delivery.
