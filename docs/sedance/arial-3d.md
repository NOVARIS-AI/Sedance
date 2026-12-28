# Arial 3D generation

Arial is Sedance's 3D asset-generation interface. The first live provider adapter is Tripo API v3.

## Server configuration

Set `TRIPO_API_KEY` as a server-side environment secret for the Sedance Gateway. Never put this key in browser code, app configuration, a committed file, or a model prompt.

Optional: set `TRIPO_MODEL` to a Tripo model identifier supported by the account. The default is `v3.5-20261108`.

## Current workflow

1. The agent calls `arial_generate_3d` with a text prompt.
2. The server creates a Tripo text-to-model task and polls its task status with a bounded timeout.
3. On success, Arial inserts the returned HTTPS GLB URL into the active session's Whiteboard.
4. Whiteboard loads the model through the pinned Google model-viewer web component. Users can orbit and zoom the preview; the model frame can be moved and resized using the existing Whiteboard controls.

Generation requires an active Tripo API account and available provider credits. The integration does not bundle a key or silently purchase credits.

## Scope of this first integration

This first end-to-end path supports text-to-3D. Image and multi-view reference uploads, rigging/animation jobs, durable model-file storage, and offline model-viewer packaging remain follow-up work. Tripo's model URLs are temporary provider URLs, so production persistence should download and store generated GLB files in Sedance's approved asset storage before the provider retention window expires.
