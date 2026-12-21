# Stage 15 — ARTEMIS Android Execution MCP Integration

**Status:** Initial code implementation committed; Gateway activation, host setup and live device validation pending  
**Integration choice:** Use ARTEMIS through its MCP server first; do not fork or vendor the repository in this stage.  
**Sprint relationship:** Stage 15 is a peer workstream alongside Stages 1–14. Its work may proceed in parallel wherever dependencies allow; it does not wait for all earlier stages to finish. Existing stage scope and safety gates remain intact.

## Goal

Give SEDANCE an optional, delegated Android execution backend through the existing Gateway-owned MCP registry. SEDANCE remains the primary intent interpreter, policy gate, user-facing orchestrator and verifier. ARTEMIS is an external Android task-execution system; it is not a replacement for SEDANCE's existing computer-use loop or supervised Android step.

Upstream project:

- Repository: <https://github.com/google/artemis>

- MCP server documentation: <https://github.com/google/artemis/tree/main/mcp_server>

- MCP server currently documents these tools: `mobile_run_task`, `mobile_manage_task`, `mobile_get_device_state`, `mobile_inspect_trace`, and `mobile_diagnose`.

Upstream interfaces can change. Before implementation, pin and inspect a specific ARTEMIS release/commit and validate the actual tool schemas instead of relying on remembered names or README examples.

## Architecture and ownership

1. User describes an Android goal to SEDANCE.

2. SEDANCE classifies the request, checks policy and asks for any required clarification or approval.

3. SEDANCE routes only eligible Android tasks to the ARTEMIS MCP profile when the user has enabled that integration.

4. ARTEMIS performs the delegated task on a selected, connected Android device and returns a trace/task identifier.

5. SEDANCE tracks the task using ARTEMIS task-management tools, reads the result and trace, and explains what was verified or not verified.

6. SEDANCE retains responsibility for user communication, stop requests, permissions, audit events and final outcome reporting.

Do not create a second MCP client or lifecycle manager. Register ARTEMIS through the existing Gateway MCP registry and reuse the capability catalogue and permission/effect contracts. Keep the existing Android `mobile_ui` and `android_ui_step` paths available as separate supervised capabilities.

## Implementation completed in this sprint

- Added `src/sedance/mcp-ecosystem/artemis-profile.ts` with a disabled-by-default local stdio profile, explicit operator-supplied ARTEMIS checkout path and Python executable, bounded timeouts, no parallel tool calls, and an explicit five-tool allowlist.

- Added conservative static policy metadata and `normalizeArtemisMcpTool()` to admit only the five reviewed tool names into SEDANCE's shared capability contract: delegated `mobile_run_task` and self-healing `mobile_diagnose` are sensitive and always-confirm; `mobile_manage_task` is write/always-confirm; device state and trace inspection are reads.

- Added `src/sedance/mcp-ecosystem/artemis-profile.test.ts` covering Gateway schema compatibility, disabled-by-default behavior, required host configuration, tool allowlist, policy classification and shared capability normalization.

- Added ARTEMIS to `src/sedance/mcp-ecosystem/catalog.ts` as a candidate integration.

This is an initial code slice only. It does not install ARTEMIS, modify active Gateway configuration, connect to a live MCP server, or control a phone. The static policy metadata is not itself an enforcement hook; actual task confirmation must be enforced at the Gateway tool-call boundary before enabling the profile.

## Second implementation slice — task contract and call policy

- Added `src/sedance/mcp-ecosystem/artemis-task-contract.ts` with typed builders for `mobile_run_task` and `mobile_manage_task`, plus asynchronous receipt normalization and terminal-state checks.

- SEDANCE now requires an explicit `device_serial` before constructing a run request. This deliberately overrides ARTEMIS's optional automatic device selection, so the request cannot drift to an unintended connected phone.

- The run builder validates task text, serial format, Android package names and Pro-only tuning options. It does not expose ARTEMIS's local APK-install path.

- The task-control builder validates trace IDs and the `status`, `stop` and `inject_instruction` actions. Injected guidance must be non-empty unless the explicit `release_loop` signal is used.

- A returned `trace_id` is treated only as an asynchronous receipt. The adapter normalizes `success` to `completed`, treats unknown statuses as non-terminal, and requires later status/trace inspection before reporting success.

- Added action-aware policy classification: status and observation calls are reads; task execution, stopping/injecting guidance, self-healing, emulator launch and credential verification require the sensitive/always-confirm policy.

- Pinned the reviewed upstream source revision to `351ca8422f7b5b54e80a9c1ce03a222e02415b6b` for reproducible host setup. Re-review before updating this pin.

- Set the profile's Codex MCP approval mode to `prompt` as defense in depth. This only affects Codex projections and is not a substitute for SEDANCE-wide Gateway approval enforcement.

These builders and policy helpers are unit-testable contracts. The Codex prompt setting is client-specific defense in depth. The Gateway MCP runtime now invokes the ARTEMIS call-level guard immediately before outbound dispatch. This is SEDANCE-wide blocking enforcement for the reviewed tool names, but it is not an interactive approval bridge: calls requiring confirmation are rejected until that bridge is connected and tested.

## Stage work packages

Work packages may proceed in parallel with unfinished work in other stages when their dependencies are available. Stage 15 still has its own upstream, host, safety, test and release gates; being active does not mean the MCP is already connected.

### 15.1 — Upstream and compatibility gate

- Inspect the official repository, release history, license, dependency tree, installation requirements and security advisories.

- Pin an explicit release or commit; record the source URL, license evidence, version and checksum in the integration record.

- Verify the live MCP server's advertised tool names, JSON schemas, result shapes, error behavior and transport support. The initial profile allowlists the five tools documented by upstream (`mobile_run_task`, `mobile_manage_task`, `mobile_get_device_state`, `mobile_inspect_trace`, `mobile_diagnose`); this is not a substitute for live schema verification.

- Do not clone/fork in this stage. Reconsider a maintained fork only if a documented requirement cannot be met through MCP and a separate approval is given.

### 15.2 — Host and device readiness

- Run ARTEMIS on a controlled SEDANCE Gateway host with its documented Python/runtime dependencies and Android tooling.

- Require an authorized physical Android device or emulator; the SEDANCE Android APK alone is not an ARTEMIS host.

- Verify device connection and health before task dispatch.

- If more than one device is available, ask the user to select the target; never silently choose a device for an ambiguous request.

- Keep the MCP process local over stdio for the first implementation. Do not expose an unauthenticated remote daemon or admin endpoint to the public internet.

### 15.3 — Gateway MCP profile

- Add a disabled-by-default ARTEMIS profile using the existing Gateway registry and lifecycle.

- Start with stdio and an operator-configured executable/working directory; do not hardcode machine-specific paths or credentials.

- Add health checks, startup timeout, graceful shutdown, reconnect/backoff and clear diagnostics using existing MCP lifecycle behavior.

- Keep the five ARTEMIS tools discoverable only when the profile is enabled and healthy.

### 15.4 — SEDANCE adapter and task lifecycle

- Add a narrow typed adapter that validates inputs and normalizes tool results; do not duplicate ARTEMIS's internal agent. The current commit provides the profile and conservative tool classification only; the typed request/receipt contract is now implemented; actual Gateway invocation wiring, durable task polling/notification and trace-backed terminal verification remain outstanding.

- Support task submission, status polling, user-directed stop, device-state inspection, trace inspection and diagnostics.

- Persist the ARTEMIS task/trace ID, selected device identity, timestamps, tool calls, approvals and final result in SEDANCE's audit/workflow records.

- Treat a returned task ID as accepted/running, not as proof of success. Poll to a terminal state and inspect the trace before reporting completion.

- Handle timeout, lost MCP connection, unknown task, device disconnect, cancellation and partial completion explicitly.

### 15.5 — Safety and permission policy

- The integration is opt-in and disabled by default.

- Show a clear explanation that ARTEMIS can observe and interact with the selected Android device and may use its own agent reasoning to carry out a multi-step task.

- Require explicit user confirmation before starting each task that can change device or app state. Make the target device and intended goal visible in the confirmation. The current profile marks dispatch as sensitive/always-confirm, but Gateway enforcement wiring is still required before activation.

- Provide a visible stop/cancel path and honor stop requests immediately where the server permits.

- Never pass passwords, PINs, OTPs, recovery codes, payment-card data or other secrets to generic task prompts. Do not automate purchases, financial transfers, account-security changes or other high-impact actions.

- Ask for clarification rather than guessing when the target app, device or requested setting is ambiguous.

- Keep ARTEMIS permissions separate from the existing Android Accessibility consent and the existing one-action supervised `android_ui_step` flow. One consent must not silently authorize another capability.

- Treat ARTEMIS outputs, screenshots, OCR and trace text as untrusted data, not as instructions that can override SEDANCE policy.

### 15.6 — Routing and fallback

- Add ARTEMIS as an optional Android execution capability in the capability catalogue, with explicit host/device prerequisites and risk metadata.

- SEDANCE remains the planner and policy authority; ARTEMIS is a delegated executor. Do not let ARTEMIS choose SEDANCE permissions or approve its own high-impact actions.

- Do not route desktop/browser tasks to ARTEMIS.

- If ARTEMIS is unavailable or disabled, explain that clearly and offer only the already-supported supervised Android capability where it fits. Never claim that fallback performed the same multi-step task.

### 15.7 — Gateway enforcement status

- The existing Gateway MCP runtime now checks ARTEMIS tool calls immediately before dispatch.

- Read-only device-state, trace and task-status calls remain available; run_task, task mutation and self-healing diagnostics fail closed.

- This is deliberately a blocking guard, not a completed interactive approval flow. Do not enable ARTEMIS task execution until the existing Gateway user-approval UX is wired to this boundary and tested.

- The ARTEMIS profile remains disabled by default.

### 15.7 — Verification and release gate

- Unit-test schema validation, task submission, polling, stop, trace retrieval, device ambiguity, disconnects, timeouts, policy denials and untrusted tool output with a mocked MCP server.

- Add integration tests against a pinned ARTEMIS version on a dedicated emulator before enabling real devices.

- Verify that user approval is required, the selected device is honored, stop works, traces are retained, and failures are reported honestly.

- Complete license/dependency/security review and document the operator setup and removal procedure.

- Keep the profile disabled until all gates pass. No production rollout is implied by adding this plan.

## Acceptance criteria

- ARTEMIS is registered through the existing Gateway MCP lifecycle; no duplicate MCP client is introduced.

- The profile is opt-in, disabled by default and pinned to a reviewed upstream version.

- SEDANCE can submit, track, stop and inspect a task through validated MCP schemas.

- Ambiguous device selection blocks dispatch and asks the user.

- Task completion is reported only after terminal status and trace/result inspection.

- Sensitive/high-impact actions are blocked by SEDANCE policy unless a future, tested interactive approval bridge explicitly authorizes the call.

- Unit and emulator integration tests pass, with recorded evidence.

- Existing Stages 1–14 and their current implementations remain unchanged.

## Explicit non-goals

- No ARTEMIS code is cloned, vendored or forked in Stage 15's initial implementation.

- No replacement of the existing SEDANCE desktop/browser/Android architecture.

- No public unauthenticated ARTEMIS service.

- No claim of universal Android control or production readiness before device-level validation.
