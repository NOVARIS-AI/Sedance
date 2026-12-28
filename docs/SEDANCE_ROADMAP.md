# SEDANCE roadmap status

Reference plan: the 12-stage master scope. Update this table when a stage changes.
"Library" means tested code that nothing in the product calls yet.

## Roadmap continuity — do not reset stage numbering

This 12-stage core product scope is retained as written. It does **not** replace or renumber the earlier 14-stage Sedance ecosystem plan. The separately added **Stage 15 — ARTEMIS/MCP execution integration** also remains on the original tracker. Keep those historical stages and their completion gates when continuing implementation; do not create a fresh roadmap or mark a stage complete merely because code exists on a branch.

The Arial work in PR #12 is implementation within the existing core roadmap (primarily Stage 4 Whiteboard rendering and Stage 8 3D generation), not a new numbered stage. The authenticated local GLB preview path is part of that same integration. Stage completion still requires product registration, tests, and runtime/device verification where applicable.

| Stage | Work | Status | What exists / what is missing |
| ----- | ---- | ------ | ----------------------------- |
| 1 | Audit and preserve | Partial | Changes remain additive. Agentic Hub, DeskDive/Skydive computer-use, Android Control and Task Coordinator code has been found across Sedance branches and open PRs; merge ancestry, registration and device verification still need a full audit. |
| 2 | Skydive-inspired interface | Partial | Live View/Screen Relay and computer-use integration code exists on the Sedance branches/PRs. The complete minimal overlay, compact command bar, visible cursor and interruption flow still need end-to-end verification. |
| 3 | Transparent Whiteboard foundation | Partial | `whiteboard` agent tool shows a board inline in chat. No full-screen transparent desktop window. |
| 4 | Whiteboard rendering engine | Partial | Boxes, ellipses, text, arrows, bar charts and the Arial GLB viewer/local asset preview are implemented on PR #12. Rich simulations, document/presentation rendering and full 2D/3D scene tooling remain. |
| 5 | Task routing | Library | `src/sedance/router`. In the product, the agent still chooses tools itself. |
| 6 | Browser and desktop interaction | Partial | `computer_goal` drives the desktop through the `computer` tool. Sensitive clicks are refused: no approval prompt yet. Not run on a real device. |
| 7 | Agentic Hub integration | Partial | Agentic Hub runtime, catalog and orchestration work exists in the open PR/branch set (including PR #11). It is not complete until registration, merge, CI and real task execution are verified. |
| 8 | Arial 3D generation | Partial | PR #12 adds Tripo text/image/multi-view generation, GLB archive, rigging/animation and authenticated local Whiteboard previews. CI and real provider/device smoke tests are still required; Avatar Studio and video-frame ingest remain. |
| 9 | Avatar rigging, animation, voice | Partial | Presence animation-state library remains; PR #12 adds real rigged GLB and preset animation generation. Persistent character presentation, voice-reactive expressions/lip-sync and full avatar renderer remain. |
| 10 | Customisation studio | Library | `src/sedance/presence/settings.ts` validates preferences. No screen or storage. |
| 11 | Android and desktop experience | Partial | `device-session.ts` now routes Android and desktop through one planner/observation/verification loop. Android remains one approved action per user turn; desktop uses bounded multi-step execution with approval for consequential actions. Real paired-phone and desktop-host smoke tests remain. |
| 12 | Integration, performance, reliability | Partial | Whiteboard, media-reference, provider and rendering tests are being added. Full CI, device/browser smoke tests, performance checks and end-to-end acceptance are still outstanding. |

Pause and redirect (`src/sedance/session`) are library code. Stopping a run from chat does cancel `computer_goal`.

Whiteboard limits: boards are held in memory until the gateway restarts, and edits made on screen are not sent back to the agent.
