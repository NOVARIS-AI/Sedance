# SEDANCE Stage 12 — Live Session Foundations

## Implemented

`src/sedance/live/live-session-controller.ts` provides a transport-neutral session state machine whose media transport is declared as WebRTC.

It currently enforces:

- explicit permission requests for screen, microphone and camera sources;
- no session start until every requested permission is granted or declined;
- no media session start until at least one source is explicitly permitted;
- pause and resume transitions;
- user interruption of assistant output and explicit assistant resumption;
- terminal stop and failure states;
- an ordered event log suitable for telemetry and UI state.

## Intended media architecture

```text
Desktop / Android host capture
        |
        | explicit host permission
        v
Local Media Bridge
        |
        | WebRTC encrypted media tracks
        v
SEDANCE Live Transport
        |
        +--> Vision frame sampler
        +--> Speech recognition
        +--> Voice response
        +--> Annotation / overlay channel
        |
        v
Live Session Controller
        |
        +--> pause / resume
        +--> user interruption
        +--> stop / failure
```

MCP is not the media transport. MCP tools can request a live-session operation or retrieve session metadata, but audio/video tracks must travel through the media transport.

## Current Android bridge

The Android app now has a separate sampled-screen path:
- a Phone Capabilities action starts MediaProjection after Android's system prompt;
- the user separately approves forwarding frames to the paired Gateway;
- the in-process frame bus is bounded and does not persist recordings;
- the Gateway forwards bounded JPEG frames to the paired viewer and samples frames for image understanding;
- the Android settings panel and foreground notification disclose that sampled frames may be processed by the configured image-understanding provider.

This is not the WebRTC transport described above. It is a bounded JPEG-over-node-events bridge, sampled for model understanding, and it is not yet injected into the active task planner.

## Important boundaries

- The controller is a tested state machine, not a completed WebRTC implementation.
- No microphone or camera capture bridge is implemented by this module.
- The host application must request OS-level capture permission and call the controller only after the user grants it.
- A global stop action must close media tracks and terminate the remote peer connection in the eventual transport adapter.
- User interruption must cancel the active assistant generation without silently ending the user's media stream.
- Media retention and recording must be explicit and separately controlled.

## Stage 12 status

- [x] Live-session state and event contracts.
- [x] Explicit media consent state machine.
- [x] Pause/resume, interruption and stop transitions.
- [x] Unit tests for permission sequencing and terminal state.
- [ ] WebRTC peer connection, signaling and reconnection adapter.
- [x] Android MediaProjection screen capture, separate Gateway-sharing approval, bounded JPEG forwarding and paired viewer preview.
- [ ] Desktop screen capture and microphone bridges.
- [ ] WebRTC peer connection, signaling and reconnection adapter.
- [ ] Active-task vision context injection, live audio processing and overlay rendering.
- [ ] End-to-end interruption and global-stop tests on real devices.
