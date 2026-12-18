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

## Important boundaries

- The controller is a tested state machine, not a completed WebRTC implementation.
- No screen or microphone capture starts from this module.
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
- [ ] Desktop/Android screen capture and microphone bridges.
- [ ] Live vision/audio processing and overlay rendering.
- [ ] End-to-end interruption and global-stop tests on real devices.
