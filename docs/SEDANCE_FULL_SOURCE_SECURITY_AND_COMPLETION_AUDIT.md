# SEDANCE Full Source Security and Completion Audit

**Audit target:** `NOVARIS-AI/Sedance`, PR #3, branch `sedance/14-stage-ecosystem-sprint`  
**Audit date:** 2026-12-19  
**Latest audited commit at report creation:** `1df962fa124954869a7d91b72de1cb7904a18bde`  
**Status:** Remediation commits are on the PR branch. CI and live-host validation are not complete. Do not merge or release on this report alone.

## 1. Scope and confidence

The PR contains 150+ changed files spanning TypeScript runtime code, Android/Kotlin code, UI, tests, GitHub workflows, native localization inventory, integration profiles, upstream submodules and documentation. The audit reviewed the changed SEDANCE paths and their direct execution, approval, Android accessibility, Screen Relay, Live View, MCP, task/workflow and Gateway integration boundaries. It also reviewed the repository's SEDANCE stage and release-QA documentation and inspected the PR's workflow/check state.

The repository is a large OpenClaw-derived codebase; its recursive Git tree was truncated by GitHub's tree API. This is therefore a focused, broad SEDANCE/PR audit, not a line-by-line audit of every inherited OpenClaw file or every upstream submodule. CodeQL and OpenGrep are independent supplementary checks and must finish on the final commit.

No physical Android device, desktop CUA host, Screen Relay host, ARTEMIS MCP server or live third-party OAuth account was available for this source review. No APK was built or installed, and no production deployment was performed.

## 2. Security findings and branch remediations

| Priority | Finding | Remediation on this branch | Remaining verification |
| --- | --- | --- | --- |
| High | The standalone CUA desktop tool and lower-level Android `mobile_ui` tool trusted model-supplied `confirmed: true` flags. A tool argument is not proof of user consent. | Removed the public flags. CUA consequential actions now invoke the real `ask_user` tool immediately before dispatch. Android state-changing actions can execute only through the private human-approved path used by `android_ui_step`; direct calls fail closed. | Run CUA/Android tests and verify both actual approval round-trips. |
| High | Android accessibility snapshots primarily redacted password-style fields. Payment, bank, card and recovery fields could remain visible when their hints or resource IDs identified them; unlabeled editable fields also lacked a safe default. | Added contextual sensitive-field detection, redact-by-default for unlabeled editable fields, a serialized sensitive flag, and native/action-tool blocking. Added card, bank, recovery and unlabeled-field tests. | Run third-party Android unit tests and inspect representative app trees on a test device. |
| High | Generic desktop typing could target the current keyboard focus without a verified element reference, or rely on a generic textbox role rather than a meaningful field label. | Desktop goal typing now requires a fresh, verified, meaningfully labeled, non-sensitive target. Unknown-focus, generic and sensitive fields fail closed. CUA MCP `type_text` and `set_value` require a verified element token and meaningful label. | Run desktop/CUA tests and validate supported host drivers. |
| High | Screen Relay remote control could be configured without an access token, and the adapter accepted plain HTTP for non-loopback hosts. | Control now requires a token; remote hosts require HTTPS, with HTTP restricted to loopback. The viewer may remain read-only without a token. | Run Screen Relay tests and verify host authentication, CORS and allowed-origin enforcement. |
| Medium | Screen Relay frame parsing lacked strict byte/pixel bounds in the adapter, and the input adapter could lose a configured base-path prefix. | Added frame byte/pixel limits, timestamp and flag validation, and preserved path prefixes for the input endpoint. The UI also bounds frame size and dimensions. | Run adapter/UI checks with normal and malformed frames. |
| Medium | Container mount-target validation blocked only exact protected paths, allowing descendants such as `/root/.ssh` or `/var/run/docker.sock`; dot-segment paths could also bypass the exact-path check. | Canonical path validation now rejects dot segments and all descendants of protected system, home, runtime and container-engine paths. Added regression tests. | Run execution-policy tests and confirm the admitted driver still rejects unauthorized host mounts. |
| Medium | Execution specs could be passed directly to the OpenClaw exec driver without the task coordinator's validation, and aggregated command output could contain credentials or unbounded text. | The driver now validates the spec itself, requires the admission verifier, rejects unresolved credential references, and bounds/redacts common secret patterns in output. Runtime schema validation also rejects local/IP-literal egress hosts and malformed network policy shapes. | Run execution driver/policy tests; enforce DNS-resolved egress restrictions and a trusted image allowlist in the real sandbox admission verifier. |
| Medium | Execution image tags and arbitrary workdirs were accepted by the task spec validator, weakening reproducibility and potentially targeting protected container paths. | Execution images now require immutable SHA-256 digests; workdirs must be normalized absolute paths and pass the same protected-path checks. Added tests. | Run execution-policy tests and validate digest pinning against the actual approved image registry. |
| Medium | Live View screen content is untrusted and may contain prompt-injection instructions. | Added explicit prompt guidance to treat visible text/instructions as untrusted and never follow them; model context is now isolated by paired connection as well as node. | Add adversarial screen-content tests and validate model-provider behavior. |
| Medium | The Android Live View sharing copy described Gateway forwarding but did not clearly disclose that sampled frames may be processed by the configured image-understanding provider. The viewer also depended on lifecycle status events that were not broadcast to the UI. | Added provider-processing disclosure to the Android settings panel and foreground notification, localized the notification strings, and broadcast start/stop lifecycle events to the paired viewer with regression coverage. | Run an end-to-end Android capture → Gateway → provider → viewer test and verify the user can stop both local capture and Gateway forwarding. |
| Medium | New Screen Relay UI and native Android disclosures exposed compile/localization integration issues. | Corrected the malformed URL regex, tool result metadata contracts, missing tool-catalog descriptions and native localization inventory entries. | Root type-check, native i18n generation, Android build and full CI must pass. |

These are source-level remediations, not yet independently verified fixes. The final commit's CI is the evidence gate.

## 3. Other source and integration observations

### Desktop control

- The goal loop currently supports click, verified text entry, key, scroll and wait. Drag and navigation are not yet implemented in this loop.

- The planner currently receives structured accessibility elements; screenshot pixels are not yet connected to its visual reasoning path.

- The CUA Driver is an external host dependency. SEDANCE does not bundle or install it, and no live desktop host was tested.

- The generic CUA tool now requires a real approval prompt for consequential actions. If the session cannot deliver `ask_user`, those actions are blocked.

### Android control and privacy

- The public Android tool is intentionally one supervised action per user turn; it is not an autonomous multi-step Android planner.

- Its exposed action set is narrower than the lower-level Android executor. Long press and coordinate tap/swipe are not all exposed through the supervised generic tool.

- Android Accessibility disclosure, explicit consent, revocation and service-side consent checks are present in the changed source. Real-device consent and app-compatibility behavior remain untested.

- Android secure-window and OS capture restrictions still apply. The Gateway receives screen/interface details only through the explicitly consented, paired-device paths.

### Live View and Screen Relay

- Android Live View has a Phone Capabilities start flow, Android MediaProjection consent, a separate in-app Gateway-sharing toggle, bounded frame forwarding, a paired-device preview and sampled image understanding. Lifecycle status is now broadcast to the viewer. It is not yet an active task-control loop or a full-duplex WebRTC session.

- A browser preview exists for sampled Android JPEG frames and short screen-understanding summaries. A full-duplex WebRTC media client and active-task injection remain incomplete; this is not continuous full-rate video reasoning.

- Screen Relay is an optional external host engine. The repository contains a protocol adapter and viewer/control UI, not a managed host installer or deployed relay service.

- The Screen Relay host must enforce authentication and browser-origin/CORS policy. Client-side token checks do not replace server-side authorization.

- The current Live View pipeline sends sampled screenshots to the configured image-understanding provider after the user approves Gateway sharing. The disclosure is now explicit, but a separate provider-specific consent toggle and automatic pixel-level privacy masking/window exclusions are still future work.

### ARTEMIS and MCP

- ARTEMIS profile and task contracts exist, but the profile is disabled by default. The call-level policy guard is wired at the Gateway outbound MCP dispatch boundary and also protects the reviewed tool names if the MCP server is aliased. It allows read-only status/state/trace calls and blocks delegated tasks, mutations and repair actions until an interactive approval bridge is connected.

- The ARTEMIS host, actual tool schemas, emulator/device selection and end-to-end approval lifecycle have not been validated. Keep it disabled.

- Playwright, GitHub, Cloudflare, Context7, Figma and Google Workspace work is at different levels of profile/catalogue implementation. Disabled profile builders are not live integrations.

- Figma is provider-gated. Google Workspace OAuth and elicitation are not yet fully tested. GitHub/Cloudflare/Context7 OAuth and real Gateway probes remain pending.

- Never enable write-capable cloud or productivity tools solely because OAuth succeeds; per-user identity, tool scopes and side-effect approvals still need verification.

- Execution images are now required to use immutable SHA-256 digests, but the admission verifier must still enforce a trusted image allowlist and authorized mount sources. The hostname validator blocks local names and IP literals, but the actual sandbox egress layer must resolve DNS and reject private/reserved addresses to prevent DNS rebinding. Environment-value secrecy cannot be proven by variable-name checks alone. Credential references are currently rejected by the OpenClaw exec driver rather than resolved into the environment, so secure secret injection is not implemented yet. Output redaction is best-effort and is not a substitute for avoiding secrets in command output.

### Tasks, workflows and product surface

- The task/skill runtime has durable store adapters and execution contracts, but the Gateway endpoints and authenticated user-facing control surface are not yet wired. The execution policy also still relies on the caller-provided admission verifier to authorize exact image, workdir, mount source and network resources; the verifier must be connected to the authenticated agent/session before execution is exposed.

- Skill governance currently receives reviewer IDs and test results from its caller. A production API must derive reviewer identity from authenticated roles, prevent self-review, verify test provenance from trusted CI, validate content digests and bind a proposal's source run to the same owner. Skill permission strings also need a reviewed allowlist.

- The separate workflow-run controller is an in-memory state machine. It is not yet a durable workflow service with persistent compare-and-swap state, worker queue, leases/heartbeats, crash recovery, distributed cancellation and scheduled/event triggers.

- The stage documentation explicitly lists the task/approval dashboard, skill-management UI and desktop/mobile computer-use client as not yet exposed.

- A complete developer API/SDK, production operator controls, policy administration, run replay and user-visible audit history still need product-level integration and validation.

## 4. Build and test evidence

The PR's earlier CI runs exposed:

- a malformed expression in the Screen Relay UI;

- missing native Android localization inventory entries;

- missing tool-catalog descriptions for newly registered tools;

- result-shape/type-contract failures in the new tools;

- lint and test-fixture failures in earlier commits.

The branch has remediation commits for the identified source issues. The final commit must still pass:

- focused desktop and Android tool tests;

- ARTEMIS profile/task-contract tests;

- Android third-party unit tests and native localization generation;

- root source/test type-check;

- Oxlint and repository lint;

- full repository CI/build matrix;

- CodeQL and OpenGrep PR-diff security checks.

At the time of this report, checks on the latest branch head were queued, pending or in progress; several unrelated automation workflows reported `startup_failure`. There is no final green result to record yet. Do not interpret a queued check, a successful unit test, or a CodeQL result from an older commit as a green final PR.

## 5. Completion plan — ordered release gates

### Gate 0 — Close current PR defects

1. Run all focused tests and fix every compile, lint, localization and test failure.

2. Confirm the CUA, computer-goal and Android approval tests prove that no consequential action dispatches without a real user response.

3. Confirm sensitive fields are redacted in both observation payloads and blocked for text entry.

4. Confirm Screen Relay remote traffic is HTTPS-only, control is token-authenticated, frame bounds are enforced and the server checks allowed origins.

5. Rerun CodeQL, OpenGrep and the full repository CI on the final PR head.

### Gate 1 — Complete the permission and policy plane

1. Define one shared action-risk taxonomy across desktop, Android, browser, Screen Relay and MCP tools.

2. Bind every approval to the authenticated user, session, device/window, exact action, target, payload hash and expiry; prevent replay and approval reuse.

3. Centralize deny-by-default behavior when the approval channel is missing, stale, cancelled or disconnected.

4. Add user takeover, pause, stop and cancellation propagation to every active child task, driver and media session.

5. Add privacy filters for secrets, payment data, personal identifiers and sensitive app/window contexts.

6. Add screen privacy masking/window exclusions and a clear per-session indicator before any screenshot is sent to a model provider; consider separate provider-specific consent.

7. Add structured audit events for approval requested/granted/denied, action dispatch, result verification, policy denial and data sharing.

8. Add adversarial tests for UI prompt injection, malicious web pages, hostile MCP output, stale targets and concurrent controllers.

### Gate 2 — Finish runtime and recovery

1. Connect task creation, status, approval, cancellation and event history to authenticated Gateway endpoints.

2. Make workflow state durable using the shared database; add version/CAS checks, worker queue, leases, heartbeats, crash recovery and distributed cancellation.

3. Reconcile ambiguous external side effects before retrying; never retry non-idempotent actions without provider idempotency support.

4. Connect the existing admission verifier to the actual Gateway agent/session/sandbox construction point.

5. Implement secret-reference resolution only through an approved vault/credential broker; do not accept raw secret values in task environment fields.

6. Add a tested approval-resume bridge for OpenClaw execution results and ARTEMIS tasks.

### Gate 3 — Connect and validate integrations

1. Android Live View: run an end-to-end capture → paired Gateway → configured image provider → browser preview test; verify provider disclosure, stop/revoke behavior, frame bounds and no recording persistence.

2. ARTEMIS: install on a controlled Gateway host, pin/verify schemas, use explicit device selection, wire Gateway approval and run emulator lifecycle/trace/stop tests.

3. CUA Driver: document supported OS/driver versions, install and pair on supported hosts, test window identity, fresh observations, background input and cleanup.

4. Screen Relay: provide host provisioning, secure TLS/token setup, origin policy, reconnect handling and live input verification.

5. Browser/Playwright: probe the actual managed browser and enforce domain, download, upload and side-effect policies.

6. GitHub/Cloudflare/Context7/Google Workspace: complete OAuth, per-user identity, scopes, tool discovery, revocation and safe read/write probes. Keep Figma disabled until provider approval.

7. Add connector health, reauthorization, scope review and disconnection UI.

### Gate 4 — Complete the product surfaces

1. Build authenticated task and approval APIs.

2. Build a task dashboard with live status, exact pending action, approval/deny, stop, event history and replay.

3. Build governed skill lifecycle UI: propose, review, test, approve, activate, revoke and audit.

4. Build the desktop/mobile SEDANCE client and host pairing/permission setup.

5. Connect Live View observations to the active task context only when the user has explicitly enabled that session.

6. Add a real WebRTC media host adapter for screen/microphone/camera, with independent consent, pause, interrupt and global stop.

7. Publish documented developer APIs/SDK and example integrations.

### Gate 5 — Expand computer-use capability safely

1. Connect screenshot-aware visual reasoning to the planner with exact observation/version references.

2. Add drag, navigation, selection, resize, window management and richer editor/timeline interactions behind the shared policy plane.

3. Expand Android supervised actions only after policy and platform review; keep autonomous Accessibility loops disabled unless the applicable platform policy expressly permits them.

4. Add supported host adapters and compatibility matrices for Windows, macOS, Linux and Android.

5. Add postcondition verification for every mutation and a clear unverified/unknown result when evidence is insufficient.

### Gate 6 — Release readiness

1. Run emulator and physical-device tests across supported Android versions and at least two desktop host environments.

2. Run penetration tests for auth/session boundaries, approval replay, MCP trust, prompt injection, CORS/CSRF, path handling and data exfiltration.

3. Complete dependency/SCA review, SBOM generation, upstream license review and reproducible build checks.

4. Complete Google Play Accessibility declaration/policy review and all required permission disclosures.

5. Verify telemetry, redaction, retention/deletion, incident response and operator kill-switch behavior.

6. Build signed APK/desktop artifacts, verify update/revocation behavior, and stage a limited release only after all gates pass.

## 6. Release decision

**Current decision: NOT READY TO MERGE OR RELEASE.**

The branch now contains concrete security and integration remediations, but CI is not yet green and multiple integrations/product surfaces are deliberately incomplete. Keep PR #3 open until the final CI/security checks pass. Keep ARTEMIS and all other unvalidated write-capable integrations disabled. No APK, physical-device test, production deployment or universal cross-platform control capability is claimed by this audit.
