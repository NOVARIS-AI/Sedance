# SEDANCE source assessment: Freefall

**Repository reviewed:** [walidboulanouar/freefall](https://github.com/walidboulanouar/freefall)  
**License observed:** MIT (retain the copyright and license notice in any substantial reuse).  
**Review type:** static source/README inspection; not a runtime test, dependency audit or security audit.

## Executive decision

Freefall is a useful reference for SEDANCE's computer-use safety and desktop interaction design. It should **not** be merged wholesale into SEDANCE and should not become a second agent runtime. Keep it as an optional desktop-computer-use integration/reference, while SEDANCE continues to use OpenClaw as its primary Gateway, tool registry and execution foundation.

## What Freefall contains

- A Python brain that owns planning, decisions, task/session state, command parsing, the safety gate and a local WebSocket/control service.
- A native Swift macOS companion app, plus Rust client components for shared protocol and cross-platform input/safety logic.
- Continuous screen-frame and voice input, streaming command dispatch, accessibility-backed target resolution and a separate fast decision lane.
- An MCP bridge exposing observation, task, action, decision, stop and mode-selection tools.
- A local run log/replay and timing/benchmark path.

The README identifies macOS 14+ on Apple silicon as the primary app target. Windows and Linux are explicitly preview platforms. The Python package describes its Windows CLI as experimental. There is no Android client documented, so Freefall is not a direct installable companion for SEDANCE's Android-first usage.

## Strong ideas worth adapting

### 1. Deterministic safety gate

The Python gate documents an ordered decision process: hard-deny rules first, always-confirm rules next, then a bounded risk decision with an offline fallback, followed by a target-name risk floor. A low model risk score does not override hard rules. This is stronger than asking the model whether an action is safe and trusting the answer.

SEDANCE adaptation: define a policy contract owned by SEDANCE, with deterministic deny/approval rules before dispatch. Keep model risk scoring advisory only. Make the policy decision and its reason part of the task event journal.

### 2. Input arbitration and emergency stop

The shared Rust safety code describes a double-Escape kill switch, immediate interruption when the human takes over, and mode checks for Dry-run, Guide, Background and Drive. The acting lock prevents two agents from controlling the same computer at once; failure to establish the lock is fail-closed.

SEDANCE adaptation: require explicit control-session ownership, human interruption, cancellation propagation and a single active input lease per desktop session. These should be enforced by the execution client/driver, not only by prompts.

### 3. MCP as a thin control surface

Freefall's MCP tools call into its existing brain/session. They do not create another planner. The optional HTTP MCP endpoint requires a long bearer token and restricts its listener to loopback.

SEDANCE adaptation: expose existing SEDANCE task, observe, approval and stop operations through the existing MCP/tool registry. Do not run a second MCP-side planner or duplicate task state.

### 4. Privacy and observability

Freefall discloses which screen/audio data is sent to the chosen provider, offers app-scoped capture, and documents local JSONL run logs. Its security notes also describe password-field redaction limitations, including best-effort cases. This is a useful transparency model, not proof that screen capture is risk-free.

SEDANCE adaptation: require capture consent, visible capture status, per-app scope where supported, sensitive-field masking, short retention controls and a clear record of what data is sent to which provider. Never promise complete masking until tested on each supported OS/app combination.

## Boundaries and risks

- Screen and voice content can leave the device for the configured model/decision provider; logs can contain prompts, typed text and model output. This must be opt-in and clearly disclosed in SEDANCE.
- Computer-use actions can affect real accounts and files. SEDANCE must retain deterministic approvals for irreversible or sensitive actions, even if a model predicts low risk.
- The README says users can turn confirmations off. SEDANCE should not copy that global bypass as a default; policy exceptions must be narrow, visible and auditable.
- The MCP HTTP token and local control-channel design are implementation details to review, not a reason to expose a remote control endpoint by default.
- Freefall's Swift UI, Python brain, Rust client stack and app-specific protocols overlap with systems SEDANCE already has through OpenClaw. Importing them wholesale would create duplicate loops, gateways, permissions and lifecycle ownership.

## Proposed SEDANCE integration order

1. Finish and test SEDANCE task leases, fencing, approval transitions and durable event storage.
2. Add a provider-neutral computer-use policy interface: deny / require approval / allow, with deterministic rule precedence and a reason code.
3. Adapt the existing OpenClaw browser/computer-use and sandbox mechanisms behind a SEDANCE-owned execution-driver contract.
4. Add user interruption, stop propagation, session ownership and one-active-controller enforcement.
5. Add privacy controls and audit events for capture scope, provider destination, approval, action dispatch and outcome.
6. Only then evaluate Freefall as an optional external desktop client/driver on supported desktop platforms. Benchmark it and review its current license, dependencies and security posture before copying any code.

## Source paths inspected

- `README.md`: platform scope, architecture, modes, providers, MCP, privacy and safety overview.
- `LICENSE`: MIT terms.
- `SECURITY.md`: disclosure, kill switch, confirmations, password masking caveats, telemetry and local logs.
- `pyproject.toml`: pinned Python dependencies and platform classifiers.
- `src/freefall/safety/gate.py`: deterministic allow/confirm/deny ordering and risk floor.
- `src/freefall/safety/acting.py`: exclusive acting lock and fail-closed behavior.
- `src/freefall/server/dispatch.py`: command dispatch, safety gate and stale-frame checks.
- `src/freefall/server/__init__.py`: owner-token proof and local control channel.
- `src/freefall/mcp/__init__.py`: MCP tools and HTTP bearer-token guard.
- `clients/core/src/safety.rs`: client-side mode checks, input arbitration and kill switch.

**Conclusion:** adopt Freefall's safety and observability patterns selectively. Keep one SEDANCE Gateway, one task authority, one policy authority and one execution lifecycle.
