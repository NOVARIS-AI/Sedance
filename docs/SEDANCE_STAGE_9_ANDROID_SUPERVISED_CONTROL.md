# SEDANCE Stage 9 — Android Supervised UI Control

## Scope

Stage 9 adds a paired-Android action path that reuses the existing Gateway-owned `mobile_ui` tool. It does not create a second device transport, node registry, snapshot store or accessibility bridge.

The new `android_ui_step` tool permits **one action per tool turn** and blocks a second invocation in the same turn:

1. Requests a fresh semantic snapshot from the selected paired Android node.

2. Resolves the requested element reference against that snapshot.

3. Checks the element's enabled/clickable/editable/scrollable state.

4. Blocks password, passcode, PIN, OTP, verification, recovery-code and payment-card entry fields from this generic text-entry path.

5. Shows the app, screen, target and exact proposed action to the user through the existing `ask_user` question flow.

6. Executes only if the user chooses **Approve this step**. A second action attempt in the same turn is rejected; the user must initiate the next step in a new turn.

7. Uses a private in-process execution method on the mobile tool; the model-facing `mobile_ui` tool is configured to reject every direct `act` call, even if the model supplies `confirmed: true`.

8. Sends the exact snapshot ID through that private method; the owning mobile tool performs the action and post-action re-observation.

If the user declines, the prompt expires, the snapshot is invalid, or the target is stale/disabled/incompatible, the action is not dispatched.

## Platform-policy boundary

This is intentionally a supervised, single-action interface—not an autonomous Android goal loop.

Google Play's Accessibility API policy restricts general-purpose automation and prohibits an app from using AccessibilityService to power an autonomous agent that initiates, plans and executes actions or decisions. The policy distinguishes deterministic, narrowly scoped user-defined automation from autonomous decision-making agents. SEDANCE must not represent this one-step approval path as permission to add an autonomous multi-step AI planner over Android Accessibility.

Official references:

- <https://support.google.com/googleplay/android-developer/answer/10964491>

- <https://support.google.com/googleplay/android-developer/answer/16909972>

- <https://developer.android.com/reference/android/accessibilityservice/AccessibilityService>

Before any Play Store release, the Android implementation still needs a policy review, accurate in-app disclosure and consent where applicable, a completed Play Console declaration, and device-level validation. Do not set `isAccessibilityTool=true` unless the app's core purpose genuinely qualifies as disability assistance.

## Accessibility disclosure and consent

The Android AccessibilityService implementation is currently in the Android app's `thirdParty` source set. It is not added by `app/src/main/AndroidManifest.xml`; release engineering must inspect the merged manifest for each distribution variant rather than assume the service is present in every APK.

Before opening Android Accessibility settings, the third-party build now presents a prominent in-app disclosure that explains:

- what the service can inspect (active-window interface structure, visible labels/text, control roles and available actions);

- that UI observation data may be sent to the user's paired SEDANCE Gateway when the user requests observation or control;

- that the service can perform supported actions in other apps, with the SEDANCE supervised flow requiring per-action approval;

- how to decline or disable the feature.

Only the affirmative **Enable and Open Settings** action records consent and opens Android settings. **Not Now** leaves the feature disabled. Consent is versioned in local preferences; a legacy enabled flag without the current disclosure version is reset to off and requires fresh consent. Revoking consent clears the version and disables the app's accessibility components. The service also checks the persisted consent on connection and disables itself if consent is absent.

This disclosure consent is separate from the per-action approval prompt. Neither grants the model an autonomous multi-step Android action loop.

## Supported actions

- Semantic activate of an enabled clickable element.

- Text entry into an enabled editable element, except generic sensitive-input fields.

- Scroll within an enabled scrollable element.

- Android back, home, recents and notifications actions.

- Short wait (up to five seconds).

Coordinate-only taps and swipes are intentionally not exposed by this first supervised tool. They need a separate review and fresh-screen validation design.

## Files

- `src/agents/tools/android-ui-step-tool.ts` — supervised one-action tool.

- `src/agents/tools/android-ui-step-tool.test.ts` — approval, decline, stale-target and sensitive-field tests.

- `src/agents/tools/mobile-ui-tool.ts` — supervised sessions block direct model-issued `act` calls; only the private approved-action method can dispatch.

- `src/agents/tools/mobile-ui-tool.test.ts` — verifies that `confirmed: true` alone cannot bypass the human-approval gate.

- `src/agents/openclaw-tools.ts` — registers the tool only where the session can deliver and receive an `ask_user` response.

- Existing `src/agents/tools/mobile-ui-tool.ts` remains the authoritative Android node/snapshot/action implementation.

## Remaining validation

- [ ] Run focused Node tests, lint and root type-check.

- [ ] Run `pnpm android:test:third-party` for the third-party Android flavor.

- [ ] Run type-check and lint.

- [ ] Validate on a paired Android emulator/device.

- [ ] Verify approval, decline, timeout, user takeover and disconnect behavior.

- [ ] Inspect merged manifests for every distribution flavor and complete any applicable Play Console policy declaration/review before distribution.
