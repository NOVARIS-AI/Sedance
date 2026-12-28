# SEDANCE roadmap status

Reference plan: the 12-stage master scope. Update this table when a stage changes.
"Library" means tested code that nothing in the product calls yet.

| Stage | Work | Status | What exists / what is missing |
| ----- | ---- | ------ | ----------------------------- |
| 1 | Audit and preserve | Partial | Changes are additive. Agentic Hub, DeskDive, Android Control and Task Coordinator were not found in this repository. |
| 2 | Skydive-inspired interface | Not started | Overlay and voice logic exist as libraries. No live screen, command bar or visible cursor UI. |
| 3 | Transparent Whiteboard foundation | Partial | `whiteboard` agent tool shows a board inline in chat. No full-screen transparent desktop window. |
| 4 | Whiteboard rendering engine | Partial | Boxes, ellipses, text, arrows and bar charts. No simulations, 3D models, documents or presentations. |
| 5 | Task routing | Library | `src/sedance/router`. In the product, the agent still chooses tools itself. |
| 6 | Browser and desktop interaction | Partial | `computer_goal` drives the desktop through the `computer` tool. Sensitive clicks are refused: no approval prompt yet. Not run on a real device. |
| 7 | Agentic Hub integration | Blocked | Source for the hub is needed. |
| 8 | Arial 3D generation | Not started | Needs a 3D generation model or service that returns rigged meshes. |
| 9 | Avatar rigging, animation, voice | Library | `src/sedance/presence` picks the animation state. No avatar or renderer. |
| 10 | Customisation studio | Library | `src/sedance/presence/settings.ts` validates preferences. No screen or storage. |
| 11 | Android and desktop experience | Library | Android adapter exists. Not wired to a device. |
| 12 | Integration, performance, reliability | Not started | Unit tests and one browser check of the whiteboard only. |

Pause and redirect (`src/sedance/session`) are library code. Stopping a run from chat does cancel `computer_goal`.

Whiteboard limits: boards are held in memory until the gateway restarts, and edits made on screen are not sent back to the agent.
