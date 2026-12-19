# SEDANCE external-source integration plan

Status: acquisition and adaptation plan. This file does not claim that third-party source has been copied or runtime integrations are complete.

## Product objective

SEDANCE remains the OpenClaw-based orchestration and safety layer. The original product objective is device operation: Android phone control first, then desktop and browser control, with voice/text as interfaces. Do not let framework comparisons displace end-to-end device-task success.

## Existing foundation to preserve

The current SEDANCE branch is an OpenClaw-derived repository. Its source catalog already identifies Android accessibility components, native companion infrastructure, browser tools, MCP, memory extensions, voice paths, the CUA driver dependency, task lifecycle and skill governance. Re-audit those concrete paths before adding a second implementation.

## Integration decisions by capability

| Capability | Candidate source | Decision | What to adapt or validate |
|---|---|---|---|
| Android companion and agent UX | https://github.com/wangzan101/mika | Audit first; do not wholesale merge | Android lifecycle, background execution, voice/task UX, provider abstraction, pairing and permissions. Preserve Mika attribution and Apache-2.0 notices if code is reused. |
| On-device accessibility actions | https://github.com/joungminsung/OpenPhoneUse | First component adapted; further code audit remains | The Set-of-Mark layout/drawing component is adapted into consented Live View frames at pinned commit `de9fb5dd645c2c9c1ef338f6e4e2f95019bb44ad`. Further accessibility/action code is reference-only until a measured gap is proven. Preserve the MIT notice. |
| Android task loop and recovery | https://github.com/unitedbyai/droidclaw | Reference/adapt | Action verification, retries, stuck-loop detection and ADB assumptions. Do not make ADB mandatory for the phone-only path. |
| Android agent planning | https://github.com/JMAN730/opendroid | Benchmark | Multi-step planning, accessibility integration and failure recovery. |
| Mobile GUI evaluation | https://github.com/MadeAgents/mobile-use | Benchmark | Repeatable task suite and success metrics; do not ship research harness as the runtime. |
| Desktop computer-use SDK | https://github.com/trycua/cua | Audit existing dependency first | Reuse current SEDANCE CUA integration if compatible; check sandbox, platform support and dependency versions before adding another driver. |
| Desktop live media transport | https://github.com/vercel-labs/screen-relay | Protocol adapter added | SEDANCE now receives NSL1 H.264 access units over the read-only stream and sends guarded input records through the authenticated HTTP endpoint. The engine is installed separately; H.264 UI playback, audio forwarding and real-host validation remain. Review upstream Apache-2.0 and x264 engine licensing before distributing binaries. |
| Desktop GUI agent | https://github.com/simular-ai/Agent-S | Benchmark | Screen grounding, planning and action verification; keep execution behind OpenClaw approvals. |
| Desktop voice/screen safety patterns | https://github.com/walidboulanouar/freefall | Adapt patterns only | User interruption, emergency stop, single-controller ownership and confirmation gates. Verify supported operating systems at selected commit. |
| Browser agent | https://github.com/browser-use/browser-use | Benchmark against built-in browser | Reliability, selector recovery, authentication isolation and task success. Avoid duplicate browser loops. |
| Structured browser actions | https://github.com/browserbase/stagehand | Adapter candidate | Typed actions and extraction behind existing browser session controls. |
| Durable workflow patterns | https://github.com/langchain-ai/langgraph | Pattern/adapter candidate | Checkpointing and human approval; retain SEDANCE task store as source of truth. |
| Long-term memory | https://github.com/mem0ai/mem0 | Benchmark | Recall quality, user isolation, deletion and retention semantics. Do not create a second memory store before measurements. |
| Temporal knowledge graph | https://github.com/getzep/graphiti | Benchmark | Temporal facts and provenance; only adopt if graph queries materially improve tasks. |
| Real-time voice | https://github.com/pipecat-ai/pipecat | Benchmark | Latency, interruption, transport and provider portability. Preserve existing voice paths unless tests show a gap. |
| Speech recognition | https://github.com/ggml-org/whisper.cpp | Component candidate | Offline performance and device/server resource use. |
| External app integrations | https://github.com/ComposioHQ/composio | Service/adapter candidate | OAuth scopes, token handling, action approvals and integration coverage. |
| MCP servers | https://github.com/modelcontextprotocol/servers | Selective adoption | Import only individually reviewed servers; treat each server as a separately permissioned tool. |

## Required acquisition workflow

For every selected upstream repository:

1. Record canonical repository URL, exact commit SHA, release/tag, source path and retrieval date.
2. Fetch and preserve its LICENSE, NOTICE, COPYING and relevant dependency notices.
3. Generate a file-level import manifest with source path, destination path, SHA-256, upstream commit and modification notes.
4. Inspect transitive dependencies, install scripts, native binaries, network behavior, telemetry, credential storage and update mechanisms.
5. Classify the result as reuse-library, copy-adapted-files, isolated-service, reference-only or reject.
6. Keep upstream attribution and required notices adjacent to imported code. Do not mix incompatible licenses into a distributable without legal review.
7. Add adapter contract tests, security tests and a real end-to-end scenario before enabling the integration.
8. Record the exact SEDANCE commit that imported the source and how upstream changes will be tracked.

Never copy an entire competing agent runtime merely because its feature list looks attractive. Prefer small, reviewable components with stable interfaces. Do not import code from a repository until its actual license at the selected commit has been inspected.

## Device-control safety requirements

- Require explicit user opt-in for AccessibilityService, screen capture, microphone and other sensitive Android capabilities.
- Show a visible active-control state and provide a reliable stop/pause action.
- Require confirmation for consequential actions such as sending messages, purchases, deleting data, changing security settings or sharing private information.
- Scope credentials and file access to the active user/task; never expose provider keys to device-side UI or untrusted tools.
- Keep an auditable action/result record while minimizing sensitive screen-content retention.
- Fail closed when permission, device pairing, target identity or execution admission cannot be verified.
- Do not attempt to bypass Android protected surfaces or other platform security restrictions.

## Acceptance gates

### P0 — Android phone operation
- Install and pair on a real Android 13 device.
- Observe screen/accessibility state, perform basic navigation and text entry, and recover from a failed action.
- Confirm interruption, visible control state, permission denial and app restart behavior.
- Complete a user-approved end-to-end task without ADB being required for the normal phone-only route.

### P0 — Desktop operation
- Prove one supported desktop platform end-to-end with screen observation, a reversible action, user interruption and audit history.
- Verify sandbox admission and approvals remain enforced by OpenClaw.

### P1 — Browser
- Reuse the existing browser session and prove navigation, form interaction and result verification without leaking cookies across users.

### P2 — Memory, voice and integrations
- Benchmark quality, latency, resource use, privacy controls and deletion before choosing additional services.

## Current status

- Existing SEDANCE source catalog: present.
- This integration decision and acceptance plan: added.
- Third-party repositories cloned into SEDANCE: not done by this change.
- Third-party source files copied/adapted: not done by this change.
- Runtime adapters enabled: not done by this change.
- Builds, tests and real-device checks: must be run before declaring integrations complete.

Initial upstream adaptations now exist: OpenPhoneUse-inspired compact accessibility-tree/Set-of-Mark grounding on Android, and a Screen Relay NSL1 H.264/input protocol adapter for desktop sessions. The next implementation batch is the H.264 live viewer wiring and end-to-end validation on a real desktop, followed by Android build and device checks.