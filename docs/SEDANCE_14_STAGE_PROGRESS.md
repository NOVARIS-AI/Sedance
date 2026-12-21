# SEDANCE 15-Stage Sprint — Progress

**Working branch:** `sedance/14-stage-ecosystem-sprint`  
**PR base branch:** `main`  
**Main:** untouched

## Current stage status

| Stage | Status | Evidence |
| --- | --- | --- |
| 01. Sprint baseline | Complete | Isolated implementation branch |
| 02. Existing-capability audit | Complete (source/document audit) | `docs/SEDANCE_STAGE_2_EXISTING_CAPABILITY_AUDIT.md` |
| 03. Integration catalogue | Initial implementation complete | Typed catalogue, filtering, summary, tests; catalogue now includes existing MCP, CUA, browser and Android adapters |
| 04. MCP connection lifecycle | Architecture integration complete | `docs/SEDANCE_STAGE_4_MCP_CONNECTION_LIFECYCLE.md`; reuses Gateway-owned connection lifecycle |
| 05. Capability normalization | Initial implementation complete | `capability-contract.ts` plus unit tests |
| 06. Permission integration | Enforcement map documented | `docs/SEDANCE_STAGE_6_PERMISSION_INTEGRATION.md`; runtime integration and tests remain |
| 07. Browser vertical slice | Initial implementation complete; live probe pending | Existing managed browser reused; opt-in Playwright MCP profile and tests added; see `docs/SEDANCE_STAGE_7_BROWSER_VERTICAL_SLICE.md` |
| 08. Desktop vertical slice | Basic goal loop integrated; host validation pending | Ported goal loop onto newer base, registered `computer_goal`, wired active LLM runtime, added cancellation and window/fresh-ref tests; see `docs/SEDANCE_STAGE_8_DESKTOP_VERTICAL_SLICE.md` |
| 09. Mobile vertical slice | Supervised single-action baseline integrated; device/policy validation pending | `android_ui_step` reuses `mobile_ui`, allows one action per turn, requires a real `ask_user` approval, checks fresh semantic targets and blocks generic sensitive-field entry; supervised sessions reject direct model-issued `mobile_ui` acts even when `confirmed: true`, exposing only a private post-approval dispatch path; autonomous Android goal loops are intentionally excluded under Google Play Accessibility policy; see `docs/SEDANCE_STAGE_9_ANDROID_SUPERVISED_CONTROL.md` |
| 10. Developer and cloud integrations | Initial profiles implemented; live auth pending | GitHub official MCP read-only Docker profile and Cloudflare API remote OAuth profile; see Stage 10 docs |
| 11. Productivity, design and research | Initial profiles/catalogue implemented; provider gates pending | Context7 OAuth, Figma disabled provider-gated profile, Google Workspace endpoint catalogue; see Stage 11 docs |
| 12. SEDANCE Live foundations | State-machine foundation implemented; media transport pending | Consent, pause/resume, interruption and stop controller with tests; WebRTC host adapters remain |
| 13. Workflow, verification and recovery | In-memory workflow controller implemented; persistence pending | Approval, idempotency-aware retries, cancellation and event log; see Stage 13 docs |
| 14. Release-candidate QA | Initial schema gate authored; full QA pending | MCP profile schema-validation tests added; test execution, type checks and device/provider validation remain |
| 15. ARTEMIS Android execution MCP | **Opt-in integration slice committed; activation blocked pending approval bridge and live validation** | Disabled-by-default local stdio profile, explicit host path/device targeting, five-tool allowlist, Gateway fail-closed dispatch guard, typed task contracts and focused tests; live MCP schema/host/emulator validation remains; see `docs/SEDANCE_STAGE_15_ARTEMIS_MCP_INTEGRATION.md` |

## Commits in this implementation segment

- Sprint plan and branch setup: see initial sprint commits.

- `docs/SEDANCE_STAGE_2_EXISTING_CAPABILITY_AUDIT.md`

- `src/sedance/mcp-ecosystem/catalog.ts` — catalogue now distinguishes the outbound Gateway registry, inbound MCP server, specialised CUA driver, managed browser and paired Android control.

- `src/sedance/mcp-ecosystem/capability-contract.ts` — normalizes MCP tools and first-party/native/API/media capabilities into shared metadata without granting permissions.

- `src/sedance/mcp-ecosystem/capability-contract.test.ts` — tests conservative MCP annotation handling and descriptor validation.

- `docs/SEDANCE_STAGE_4_MCP_CONNECTION_LIFECYCLE.md`

- `docs/SEDANCE_STAGE_6_PERMISSION_INTEGRATION.md`

- `src/sedance/mcp-ecosystem/playwright-profile.ts` and `playwright-profile.test.ts` — creates a disabled, isolated Playwright MCP profile using the Gateway's existing configuration schema.

- `docs/SEDANCE_STAGE_7_BROWSER_VERTICAL_SLICE.md` — operator setup and safe browser-routing policy.

- `src/sedance/computer-use-loop/` — computer goal planner, runtime binding, adapters, safety, verification, cancellation, overlay and voice-session foundations ported to the current sprint base.

- `src/agents/tools/computer-goal-tool.ts` and registration in `openclaw-tools.ts` — exposes `computer_goal` beside the existing computer tool; active run LLM runtime is wired through `completeSimple`; sensitive clicks and destructive shortcuts now require an explicit `ask_user` approval, while detected sensitive text fields are blocked.

- `src/agents/tools/computer-goal-tool.test.ts` — verifies explicit multi-window selection and fresh observation IDs.

- `src/agents/tools/android-ui-step-tool.ts` and tests — adds one-action-per-turn Android control with an in-band user approval prompt, fresh target validation and sensitive-input blocking; registered only where the session can deliver user questions.

- `src/agents/tools/mobile-ui-tool.ts` — adds a private post-approval dispatch method; direct model-facing `act` calls are blocked in supervised sessions.

- `src/agents/core-tool-facts.ts` and `src/agents/sandbox/constants.ts` — register the new tool and keep it denied in the default sandbox tool policy.

- `docs/SEDANCE_STAGE_9_ANDROID_SUPERVISED_CONTROL.md` — records the supported actions, Play policy boundary, prominent disclosure and consent requirements.

- Android third-party flavor now shows a detailed in-app Accessibility disclosure before enabling the service; explicit consent is versioned, legacy opt-ins reset to off, revocation clears consent and disables components, and the service refuses to connect without current consent.

- `apps/android/app/src/test/java/ai/openclaw/app/SecurePrefsTest.kt` — covers consent persistence, legacy opt-in reset and revocation.

- `apps/android/app/src/thirdParty/res/values/accessibility_strings.xml` — makes the Android system Accessibility settings description more explicit.

- `docs/SEDANCE_STAGE_8_DESKTOP_VERTICAL_SLICE.md` — implementation map and remaining limitations.

- `src/sedance/mcp-ecosystem/developer-cloud-profiles.ts` and tests — GitHub read-only and Cloudflare per-requester OAuth profiles.

- `docs/SEDANCE_STAGE_10_DEVELOPER_CLOUD_INTEGRATIONS.md` — operator setup and security notes.

- `src/sedance/mcp-ecosystem/productivity-design-research-profiles.ts` and tests — Context7/Figma profiles and official Google Workspace endpoint catalogue.

- `docs/SEDANCE_STAGE_11_PRODUCTIVITY_DESIGN_RESEARCH.md` — provider limitations and OAuth requirements.

- `src/sedance/live/live-session-controller.ts` and tests — media consent, pause/resume, interruption and stop state machine.

- `docs/SEDANCE_STAGE_12_LIVE_FOUNDATIONS.md` — Live architecture and missing WebRTC/device adapters.

- `src/sedance/workflows/workflow-run-controller.ts` and tests — sequential workflow state, approvals, idempotency-aware retries and cancellation.

- `docs/SEDANCE_STAGE_13_WORKFLOW_RECOVERY.md` — recovery rules and persistence requirements.

- `src/sedance/mcp-ecosystem/profile-validation.test.ts` — validates generated connector profiles against the Gateway MCP schema.

- `docs/SEDANCE_STAGE_14_RELEASE_CANDIDATE_QA.md` — focused test command, live integration gates and security release checklist.

- `docs/SEDANCE_FULL_SOURCE_SECURITY_AND_COMPLETION_AUDIT.md` — SEDANCE source audit, remediations, unfinished integrations and ordered release plan.

- `src/sedance/mcp-ecosystem/artemis-profile.ts` and `artemis-profile.test.ts` — adds a disabled-by-default local stdio profile, explicit host configuration, five-tool allowlist, pinned upstream revision, conservative task/diagnostic policy metadata, call-level policy, a fail-closed Gateway guard and shared capability normalization.

- `src/agents/agent-bundle-mcp-runtime.ts` — invokes the ARTEMIS guard at the actual Gateway MCP dispatch boundary. Read-only calls are allowed; task dispatch, task mutations and self-healing diagnostics are blocked until interactive approval is integrated.

- `src/sedance/mcp-ecosystem/artemis-task-contract.ts` and `.test.ts` — validates explicit device targeting, run/manage task arguments, asynchronous receipts and terminal states; profile also defaults Codex approval to prompt.

- `.github/workflows/sedance-artemis-mcp.yml` — adds focused ARTEMIS contract tests, lint and root type-check on the sprint branch/PR.

- `src/sedance/mcp-ecosystem/catalog.ts` — registers Google ARTEMIS as an Android MCP candidate.

- `docs/SEDANCE_STAGE_15_ARTEMIS_MCP_INTEGRATION.md` — records the implemented profile/task-contract slice and the remaining approval UX, upstream review and device-validation gates.

- `docs/SEDANCE_BASIC_DEVICE_CONTROL_QUICKSTART.md` — documents the honest first milestone for basic desktop and supervised Android tasks, supported actions, host requirements and release gates.

- `.github/workflows/sedance-device-control-baseline.yml` — adds focused desktop goal-loop and supervised Android tests, lint and root type-check.

## Verification state

- New source files were written to and read back from the sprint branch.

- The first focused Node CI attempt exposed a test-runner configuration issue: the unit config intentionally excludes `src/agents/**`; the workflow now uses the root Vitest config for those tests.

- A previous ARTEMIS workflow attempt was cancelled (run 50428116544); no green result is claimed.

- Desktop/Android baseline run 50430858142 failed in the computer-goal test because its mocked runtime completion returned a string instead of the documented `{ text }` result shape. The test mocks have now been corrected, the approval option type has been declared, and an explicit-approval success test has been added; a fresh CI result is not yet visible, so no green result is claimed.

- Device-level tests remain pending.

- No external ARTEMIS MCP server has been installed, authenticated or live-probed in this sprint segment. Stage 15 has code and task contracts, but is not activated.

- PR #3 contains source-level remediations for desktop approval, unknown-focus typing, Android sensitive-field redaction, Screen Relay authentication/transport/frame bounds and Live View prompt injection; final CI and security scans are still pending.

- No Android device or desktop host was connected for end-to-end validation.

- `main` remains unchanged; PR #3 is open against `main`; no deployment was made.

## Immediate next work

Work proceeds across all 15 stages in parallel where dependencies allow; Stage 15 is a normal active workstream, not a stage that must wait for Stages 1–14 to be fully complete. Each stage keeps its own implementation and verification gates. Do not mark a stage complete until its evidence is recorded.

1. **Stage 14 / shared QA:** Complete the outstanding focused tests, type checks and security gates; record actual results and keep the overall release status honest.

2. **Stage 9 / Android validation:** Run supervised-step tests and validate approval, decline, timeout and disconnect behavior on a paired test device/emulator; complete the Play policy/disclosure review. Do not add an autonomous multi-step AI loop over Android Accessibility.

3. **Stages 7, 10 and 11 / live MCP validation:** Install and live-probe Playwright, GitHub, Cloudflare and Context7 on a controlled Gateway host; Figma remains blocked until provider approval.

4. **Stages 12 and 13 / runtime completion:** Add durable workflow persistence/worker leases and actual WebRTC capture/transport adapters.

5. **Stage 8 / desktop completion:** Add screenshot-image reasoning and drag/navigation support where the host advertises them, then run end-to-end tests. Sensitive clicks and destructive shortcuts now have an explicit approval prompt; detected sensitive fields remain blocked.

6. **Stage 15 / ARTEMIS integration:** The Gateway dispatch boundary enforces a fail-closed guard for calls requiring approval, and typed task/result contracts are present. Next wire the interactive Gateway approval UX to this guard, re-review the pinned upstream revision, validate live MCP schemas on a controlled Gateway host, then test against a dedicated emulator. Keep the profile disabled until those gates pass. Do not clone/fork unless a documented MCP limitation justifies it and that change is separately approved.

7. **Basic device-control milestone:** Desktop `computer_goal` supports a bounded observe-plan-act-verify loop for click, type, key, scroll and wait; sensitive clicks and destructive shortcuts now use the explicit `ask_user` prompt, and detected sensitive fields are blocked. Android `android_ui_step` supports one user-approved semantic action per turn. The quickstart and CI workflow cover this first milestone. Neither path has been validated on the user's actual desktop/phone yet.
