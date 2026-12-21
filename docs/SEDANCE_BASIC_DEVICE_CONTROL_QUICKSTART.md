# SEDANCE Basic Device-Control Milestone

## Goal

Deliver a safe first version of SEDANCE that can perform ordinary, user-directed tasks on a connected desktop or Android phone. This is a capability boundary and operator guide, not a claim that every host is already connected or validated.

## What is implemented in the sprint branch

### Desktop — `computer_goal`

The desktop goal loop is registered beside the existing computer tool. It uses the active model runtime to plan one action at a time, reads the selected window's accessibility elements, executes through the existing computer provider, re-observes, and checks whether the expected result appeared.

Supported adapter actions in this baseline:

- Click an element from the latest observation.

- Type ordinary text.

- Send a keyboard shortcut/key sequence.

- Scroll in a direction.

- Wait briefly.

- Stop, report failure, or finish when the result is visibly complete.

Window selection is explicit when more than one controllable window exists. The loop uses fresh observation references and propagates cancellation. The host's computer provider and OS permissions still determine what is actually controllable.

Sensitive desktop clicks (for example, delete, send, purchase or publish controls) and destructive keyboard shortcuts now use the existing interactive user-question prompt. The action is dispatched only when the user explicitly chooses “Approve this desktop action”; an unavailable, expired or declined prompt blocks dispatch. Generic typing into detected password, verification or payment fields is blocked. This is a confirmation boundary, not permission to automate high-impact financial or account-security tasks.

Not yet included in this baseline:

- Screenshot-image reasoning in the planner.

- Drag-and-drop and navigation actions in the desktop adapter.

- A live, end-to-end test against a user's desktop host.

### Android — `android_ui_step`

The Android path reuses SEDANCE's existing paired-device `mobile_ui` transport. It supports one supervised action per user turn:

- Activate a visible semantic control.

- Enter ordinary text into a non-sensitive editable field.

- Scroll a visible scrollable control.

- Use Back, Home, Recents or Notifications.

- Wait briefly.

Before dispatch, SEDANCE takes a fresh semantic snapshot, validates the target, displays the exact proposed action through the existing user-question flow, and dispatches only after explicit approval. Sensitive fields such as passwords, PINs, one-time codes and payment-card details are blocked from this generic text-entry path. Stale targets, declined approvals, expired prompts and invalid snapshots do not dispatch.

This is not an autonomous Android multi-step loop. The user directs and approves each action in a separate turn. Android Accessibility consent and the in-app disclosure remain separate from per-action approval.

## ARTEMIS status

Google ARTEMIS remains an optional Android MCP integration. Its profile is disabled by default and its mutating/delegated actions remain blocked until the Gateway has a real, tested interactive approval bridge. The existing supervised Android path is the safe basic-control path in the meantime.

ARTEMIS upstream:

- <https://github.com/google/artemis>

- <https://github.com/google/artemis/tree/main/mcp_server>

ARTEMIS runs on a supported host with Android tooling and a connected authorized device or emulator; adding an MCP profile to SEDANCE does not itself connect a phone.

## How to use the milestone once a host is connected

1. Start SEDANCE with a supported desktop computer provider or pair an Android node through the existing Gateway.

2. For desktop work, describe a small, reversible task and identify the target window if more than one is available.

3. For Android work, describe one action at a time. Review the app, screen, target and exact action shown in the approval prompt before approving.

4. Stop the task or take over the device whenever the observed result is unexpected.

5. Treat a task as complete only when SEDANCE has observed and verified the expected result.

Do not use this baseline to automate payments, purchases, account-security changes, deleting important data, sending messages/posts, or other high-impact actions. The desktop confirmation prompt is an additional guard for ordinary consequential UI controls; it is not a substitute for a dedicated high-impact action policy or recovery design.

## Verification and release gates

The new `.github/workflows/sedance-device-control-baseline.yml` workflow runs the focused desktop and supervised Android tests, lint and root type-check when these files change.

A green GitHub Actions run proves the checked-in unit-test and type-check suite passed. It does not prove that a particular phone, desktop, accessibility provider or operating-system permission is connected. Before calling this milestone device-ready, complete a real Android emulator/device validation and a real desktop-host validation, and record the tested OS/provider versions.

## Current honest status

- Desktop goal-loop source and unit tests: implemented; live host validation pending.

- Supervised Android action source and unit tests: implemented; paired-device validation pending.

- ARTEMIS MCP profile and task contracts: implemented as an opt-in integration slice; interactive Gateway approval and live host/device validation pending.

- Production release: not yet approved by this document.
