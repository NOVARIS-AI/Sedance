# SEDANCE 14-Stage Sprint — Progress

**Working branch:** `sedance/14-stage-ecosystem-sprint`  
**Base branch:** `sedance/phase-5-runtime-foundation`  
**Main:** untouched

## Current stage status

| Stage | Status | Evidence |
|---|---|---|
| 01. Sprint baseline | Complete | Isolated implementation branch |
| 02. Existing-capability audit | Complete (source/document audit) | `docs/SEDANCE_STAGE_2_EXISTING_CAPABILITY_AUDIT.md` |
| 03. Integration catalogue | Initial implementation complete | Typed catalogue, filtering, summary, tests; catalogue now includes existing MCP, CUA, browser and Android adapters |
| 04. MCP connection lifecycle | Architecture integration complete | `docs/SEDANCE_STAGE_4_MCP_CONNECTION_LIFECYCLE.md`; reuses Gateway-owned connection lifecycle |
| 05. Capability normalization | Initial implementation complete | `capability-contract.ts` plus unit tests |
| 06. Permission integration | Enforcement map documented | `docs/SEDANCE_STAGE_6_PERMISSION_INTEGRATION.md`; runtime integration and tests remain |
| 07. Browser vertical slice | Initial implementation complete; live probe pending | Existing managed browser reused; opt-in Playwright MCP profile and tests added; see `docs/SEDANCE_STAGE_7_BROWSER_VERTICAL_SLICE.md` |
| 08. Desktop vertical slice | Implementation integrated; host validation pending | Ported goal loop onto newer base, registered `computer_goal`, wired active LLM runtime, added cancellation and window/fresh-ref tests; see `docs/SEDANCE_STAGE_8_DESKTOP_VERTICAL_SLICE.md` |
| 09. Mobile vertical slice | Existing Android path audited; goal-loop integration pending | Paired-node `mobile_ui` and Android adapter exist; a safe approval bridge is still needed before goal-driven state changes |
| 10. Developer and cloud integrations | Not started | GitHub/Cloudflare connector setup and validation |
| 11. Productivity, design and research | Not started | Provider connector setup and validation |
| 12. SEDANCE Live foundations | Not started | Unified live audio/video session implementation |
| 13. Workflow, verification and recovery | Not started | Cross-app workflow recording/replay and durable orchestration |
| 14. Release-candidate QA | Not started | Targeted tests, platform validation, security review and release report |

## Commits in this implementation segment

- Sprint plan and branch setup: see initial sprint commits.
- `docs/SEDANCE_STAGE_2_EXISTING_CAPABILITY_AUDIT.md`
- `src/sedance/mcp-ecosystem/catalog.ts` — catalogue now distinguishes the outbound Gateway registry, inbound MCP server, specialised CUA driver, managed browser and paired Android control.
- `src/sedance/mcp-ecosystem/capability-contract.ts` — normalizes MCP tools and first-party/native/API/media capabilities into shared metadata without granting permissions.
- `src/sedance/mcp-ecosystem/capability-contract.test.ts` — tests conservative MCP annotation handling and descriptor validation.
- `docs/SEDANCE_STAGE_4_MCP_CONNECTION_LIFECYCLE.md`
- `docs/SEDANCE_STAGE_6_PERMISSION_INTEGRATION.md`
- `src/sedance/mcp-ecosystem/playwright-profile.ts` and `playwright-profile.test.ts` — creates a disabled, isolated Playwright MCP profile using the Gateway's existing configuration schema.
- `docs/SEDANCE_STAGE_7_BROWSER_VERTICAL_SLICE.md` — operator setup and safe browser-routing policy.
- `src/sedance/computer-use-loop/` — computer goal planner, runtime binding, adapters, safety, verification, cancellation, overlay and voice-session foundations ported to the current sprint base.
- `src/agents/tools/computer-goal-tool.ts` and registration in `openclaw-tools.ts` — exposes `computer_goal` beside the existing computer tool; active run LLM runtime is now wired through `completeSimple`.
- `src/agents/tools/computer-goal-tool.test.ts` — verifies explicit multi-window selection and fresh observation IDs.
- `docs/SEDANCE_STAGE_8_DESKTOP_VERTICAL_SLICE.md` — implementation map and remaining limitations.

## Verification state

- New source files were written to and read back from the sprint branch.
- Unit tests have been authored but have **not** been executed in a local checkout.
- GitHub Actions returned no workflow runs or commit status checks for the latest documentation commit. This is **not** evidence of a passing build.
- No external MCP server has been installed, authenticated or live-probed in this sprint segment.
- No Android device or desktop host was connected for end-to-end validation.
- Main was not modified and no deployment was made.

## Immediate next work

1. Validate the capability contract, catalogue and Playwright profile tests in a real checkout.
2. Install, enable and live-probe the Playwright MCP profile on a controlled Gateway host.
3. Close desktop gaps: screenshot-aware planning, action coverage, and a user-mediated sensitive-action approval callback; then test on a real host.
4. Build the Android goal wrapper over the existing `mobile_ui` tool, preserving its fresh-snapshot and confirmation requirements.
