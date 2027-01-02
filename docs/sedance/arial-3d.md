# Arial 3D generation

Arial is Sedance's 3D asset-generation interface. The first production adapter is Tripo API v3. API credentials remain server-side in `TRIPO_API_KEY`; never put them in browser code, app configuration, prompts, or committed files.

## Supported creation modes

- Text-to-3D: a prompt creates a textured GLB model.
- Image-to-3D: Arial reads a permitted workspace/media reference, uploads it to Tripo's file API, then generates a GLB.
- Multi-view-to-3D: front plus at least one of left, back, or right (up to four views) are uploaded and submitted together.
- References accept PNG, JPEG, and WebP. Each image is limited to 20 MB. Remote references are fetched through Sedance's media-reference loader and its network/file access policies before upload.

## Persistent assets

Completed GLB outputs are downloaded immediately and archived under Sedance's managed media directory at `arial-models/`. The archive is capped at 80 MB per model. The Whiteboard scene retains the managed asset path and provider task reference. The archived GLB is served to the Whiteboard through Sedance's existing authenticated assistant-media endpoint using an opaque `media://arial-models/<asset-id>` reference. The same local-media route is used for each saved animation variant, so previews do not depend on Tripo's seven-day signed URL retention.

## Rigging and animation

When `rig=true`, Arial:

1. Runs Tripo rig-check on the completed generation task.
2. Stops with a clear message if the model is not riggable.
3. Creates a GLB skeleton rig using the recommended biped or creature rig family.
4. Retargets up to five supported preset animations.
5. Archives each returned animated GLB and adds the animation variants to the current Whiteboard item.

Supported v3 biped presets currently exposed: `idle`, `walk`, `run`, `dive`, `climb`, `jump`, `slash`, `shoot`, `hurt`, `fall`, and `turn`. Creature presets are limited to the currently documented quadruped, hexapod, octopod, serpentine, and aquatic walk/march variants. The Whiteboard viewer exposes a selector when more than one animation is available.

## Tool examples

Text:

```json
{
  "prompt": "A friendly compact robot with a soft blue shell",
  "rig": true,
  "animations": ["idle", "walk", "run"]
}
```

Single image:

```json
{
  "image": "media://inbound/<image-id>",
  "prompt": "Preserve the reference silhouette",
  "rig": true
}
```

Multiple views:

```json
{
  "front": "./references/front.png",
  "left": "./references/left.png",
  "back": "./references/back.png",
  "prompt": "Reconstruct this character consistently",
  "rig": true
}
```

## Provider requirements and limits

Set `TRIPO_API_KEY` as a server-side secret. `TRIPO_MODEL` is optional; default is `v3.5-20261108`. Tripo API usage consumes provider credits according to the account and operation. Sedance does not auto-purchase credits or auto-top-up. Generation tasks use bounded polling and can be cancelled through the agent's AbortSignal. The gateway archives GLBs up to 80 MB and rejects non-GLB, oversized, or non-HTTPS outputs.

## Viewer packaging and remaining scope

The Whiteboard build prepackages the pinned Google model-viewer 4.0.0 component and its Apache 2.0 license through the repository's `prebuild` step. A remote fallback is retained if the local asset is unavailable. The Whiteboard animation selector switches between generated animation GLBs; it does not blend clips in real time.

The current Tripo workflow uses image files rather than raw video files; a video reference must first be converted into selected still frames by a separate media-ingest step. Facial blend-shape generation, live lip-sync, custom motion-capture uploads, and a dedicated Avatar Studio editor remain later work. The local archive is served through the authenticated assistant-media route; clients do not receive raw server filesystem paths.
