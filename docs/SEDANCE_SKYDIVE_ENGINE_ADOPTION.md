# SEDANCE Skydive-Style Engine Adoption

## Decision

Adopt existing open-source computer-use projects rather than rebuilding the desktop and Android interaction layers from scratch.

This is an integration plan and pinned source inventory, not a claim that either upstream application is already embedded or running inside SEDANCE.

## Selected upstream components

| Platform | Project | Pinned upstream revision | License reported by upstream |
| --- | --- | --- | --- |
| Desktop (Windows/macOS/Linux) | [lymvista/DeskDive](https://github.com/lymvista/DeskDive) | `e80f97468190952895000d6d43c1236844648c64` | MIT OR Apache-2.0 (repository metadata reports Apache-2.0) |
| Android (API 26+) | [hiteshkumarnehra800-stack/opendive](https://github.com/hiteshkumarnehra800-stack/opendive) | `d9455bc23dc7c438ee49c9483a49a73aef63d6ae` | MIT |

The exact source revisions and provenance are also recorded in `integrations/skydive/sources.json`. Re-check upstream commits and licence files before vendoring or updating either project.

## Why these projects

### Desktop: DeskDive

DeskDive already provides a native desktop agent for Windows, macOS and Linux, a resident control daemon, a native overlay/HUD, screen observation, pointer and keyboard actions, MCP tools, physical-input takeover, an immediate stop control, and a local confirmation gate for risky actions.

Its README documents the MCP entry point as `deskdive mcp` and lists these tools:

- `desktop_observe`
- `desktop_act`
- `overlay_annotate`
- `session_status`
- `session_resume`
- `session_stop`

SEDANCE already has a computer-use goal tool and a CUA/MCP driver path. DeskDive should therefore be added as an optional external MCP desktop provider first, not used to replace existing drivers until compatibility and end-to-end tests pass.

Suggested operator setup after installing a verified DeskDive release:

```bash
openclaw mcp add deskdive --command deskdive --arg mcp
openclaw mcp doctor deskdive --probe
openclaw mcp tools deskdive
```

The operator must review the discovered tool list and enable only the required desktop tools in the SEDANCE tool policy. Do not enable a second desktop controller concurrently with another controller for the same machine unless the runtime explicitly arbitrates ownership.

### Android: OpenDive

OpenDive is a native Kotlin Android application (minimum API 26) with an AccessibilityService-based screen tree, taps, text entry, scrolling, a floating control/stop overlay, a local rule planner, an optional model planner, task limits, and explicit stop/pause controls.

The inspected manifest requests Internet, overlay and microphone permissions, and declares an exported AccessibilityService protected by Android's system binding permission. The app also sets `usesCleartextTraffic=true`; this must be reviewed and restricted before any SEDANCE production distribution. Never send API keys or screen data over an untrusted network.

The upstream app currently exposes no documented MCP server or authenticated SEDANCE remote-control endpoint. Therefore, it must not be described as already connected to the Agentic Hub. The integration path is to adapt its Kotlin planner/overlay into the existing SEDANCE Android node/bridge, while retaining SEDANCE's existing fresh-snapshot, one-action approval and sensitive-field checks. Do not expose the AccessibilityService to arbitrary apps or add an unauthenticated LAN command server.

## SEDANCE integration boundaries

1. **Desktop:** use DeskDive through SEDANCE's existing outbound MCP registry and tool policy. Preserve DeskDive's local confirmation gate and physical takeover. SEDANCE must not synthesize or bypass DeskDive's local confirmation.
2. **Android:** keep the existing `android_ui_step` supervised action path as the authority boundary. OpenDive's planner and overlay are candidate upstream components; they are not permission to remove per-action approval or sensitive-field blocking.
3. **Agentic Hub:** specialist agents may propose a computer-use task, but dispatch goes through the existing SEDANCE coordinator and the platform adapter. The adapter returns observations and verified completion evidence to the parent.
4. **Credentials:** imported agent definitions and upstream app configuration never receive SEDANCE secrets by default. Use per-provider credentials and least-privilege tool allowlists.
5. **Human control:** visible active-session state, pause, immediate stop, physical takeover, and explicit confirmation for consequential actions are mandatory.

## Two-hour implementation target

A two-hour window is a target for a first integration slice, not a guarantee of a production-ready Android/desktop release.

- **0–20 min:** verify pinned revisions, licences, platform support and current SEDANCE tool contracts.
- **20–50 min:** configure and probe DeskDive through the existing MCP registry; test observe-only first, then one reversible action.
- **50–90 min:** map OpenDive's planner/overlay contracts to the existing Android node bridge without broadening permissions.
- **90–120 min:** run desktop and Android contract tests, verify stop/approval behavior, document remaining device-specific work.

If the Android bridge is not already available in the runtime, the two-hour result must be reported as a desktop integration plus an Android adapter implementation/test scaffold—not as full Android control.

## Acceptance checks

- DeskDive MCP server starts and its tool catalog is discovered by SEDANCE.
- Observe-only desktop call works before any action tool is enabled.
- A reversible desktop action is approved locally, executed once, and verified.
- Physical mouse/keyboard takeover pauses control; stop halts the session.
- Android integration obtains a fresh semantic snapshot and refuses stale or unknown targets.
- Android actions remain behind user approval; sensitive fields and payment/credential actions remain blocked.
- Both platforms return structured outcomes to SEDANCE; Agentic Hub marks work complete only after verification.
- No production build is claimed until desktop and Android smoke tests run on real supported devices.

## Known gap at this checkpoint

This commit records the source-selection and integration contract. It does not vendor upstream application code, install either application on a device, configure a live MCP server, or prove a real Android bridge. Those require runtime/device access and follow-up implementation/testing.
