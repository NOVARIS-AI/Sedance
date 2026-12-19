# Screen Relay adapter

Status: SEDANCE now has an optional protocol adapter. It does not bundle, install, start, or redistribute the upstream desktop engine.

- Upstream: https://github.com/vercel-labs/screen-relay
- Repository protocol reference: `PROTOCOL.md` (NSL1 stream, H.264 access units, 16-byte input records, HTTP input endpoint).
- Upstream package license: Apache-2.0.
- Engine licensing caveat: upstream documents that its locally built engine links system x264 (GPL-2.0-or-later); its Vercel Sandbox prebuilt image is GPL-3.0. Review upstream `THIRD-PARTY-NOTICES.md` and the selected installation path before redistributing any engine binary.
- Adapter implementation: `src/agents/screen-relay-adapter.ts`.
- Adapter tests: `src/agents/screen-relay-adapter.test.ts`.

## Integration boundary

SEDANCE connects to a separately installed and started Screen Relay engine:

- A read-only `/stream?view=1` WebSocket receives H.264 access units and sends NSL1 frame acknowledgements.
- The adapter exposes each access unit through the existing `ComputerRealtimeSource` contract as `video/h264`.
- Agent input uses the documented authenticated `POST /input` endpoint with 16-byte NSL1 input records.
- The session-level SEDANCE safety policy and explicit user-control handoff remain in front of input execution. The adapter never opens an input-owning stream.
- Tokens are offered as a WebSocket bearer subprotocol and HTTP Authorization header, never placed in URLs.

## Current limitations

- This adapter does not launch or supervise the native Screen Relay engine; deployment must provide the engine and its platform dependencies.
- The Devices page now includes a direct, read-only Screen Relay viewer. It decodes NSL1 H.264 access units with browser WebCodecs, acknowledges frames after drawing, bounds its decode queue, and keeps the access token in component memory only. It connects directly to the separately hosted Screen Relay engine; it is not yet proxied through the SEDANCE Gateway or attached to an agent task.
- The upstream README documents desktop audio, but the SEDANCE viewer and adapter currently forward video only.
- The adapter does not treat an accepted input batch as proof that the desktop app reacted; the next screen observation must verify the result.
