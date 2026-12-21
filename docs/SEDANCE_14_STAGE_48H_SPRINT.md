# SEDANCE — 14-Stage, 48-Hour Ecosystem Sprint

**Repository:** NOVARIS-AI/Sedance  
**Working branch:** `sedance/14-stage-ecosystem-sprint`  
**Base:** `sedance/phase-5-runtime-foundation`  
**Sprint objective:** deliver a coherent, testable SEDANCE ecosystem MVP in 14 stages over two calendar days.

## Delivery definition

A two-day sprint can deliver the integration foundation, working vertical slices, connector profiles, and a tested demonstration. It cannot honestly make every third-party MCP server production-ready across every operating system. External servers remain separately versioned dependencies; each must pass compatibility, permission, security, and execution checks before being enabled.

The existing OpenClaw Gateway, plugin system, MCP support, browser integration, memory, channels, and mobile companion architecture remain the core. SEDANCE will add a governed ecosystem layer around them, not a competing agent runtime.

## Stage plan

| Stage | Day / target window | Deliverable | Exit check |
| --- | --- | --- | --- |
| 01. Sprint baseline | Day 1 · 00:00–01:00 | Isolated implementation branch; preserve prior work | Branch created from the Phase 5 foundation; main untouched |
| 02. Existing-capability audit | Day 1 · 01:00–03:00 | Map existing MCP, plugin, browser, node, memory, approval and sandbox features | Every proposed integration marked reuse, extend, wrap or new |
| 03. Integration catalogue | Day 1 · 03:00–05:00 | Typed catalogue of servers, APIs, SDKs, transports, platforms and adoption status | Catalogue is searchable and covered by tests |
| 04. MCP connection lifecycle | Day 1 · 05:00–08:00 | Reuse native MCP config/client; define registration, health, discovery and disconnect lifecycle | Existing MCP transports remain compatible; no duplicate client |
| 05. Capability normalization | Day 1 · 08:00–11:00 | Common capability metadata and tool-routing contracts | Tool origin, schema, transport and supported operations are traceable |
| 06. Identity, permissions and secrets | Day 1 · 11:00–14:00 | Scoped credentials, allow/deny policies, approval gates and audit events | Unapproved or out-of-scope operations are denied |
| 07. Browser vertical slice | Day 1 · 14:00–18:00 | Playwright MCP profile and browser task verification | Navigate, inspect, act and verify in a controlled test browser |
| 08. Desktop vertical slice | Day 1 · 18:00–22:00 | Desktop adapter contract; connect existing computer-goal work to the runtime | Fresh observation, one action at a time, refusal handling and recovery |
| 09. Mobile vertical slice | Day 2 · 00:00–04:00 | Appium/UiAutomator2 and ADB integration profile | Device discovery and safe test-app interaction on an emulator/device |
| 10. Developer and cloud integrations | Day 2 · 04:00–08:00 | GitHub and Cloudflare connector profiles | Read-only discovery first; writes require scoped permission |
| 11. Productivity, design and research | Day 2 · 08:00–12:00 | Google Workspace, Figma, search and documentation connector profiles | OAuth/API scopes documented; unsupported actions clearly declared |
| 12. SEDANCE Live foundations | Day 2 · 12:00–15:00 | Screen/audio transport interfaces and session events | Capture/stream/control boundaries and stop/interruption events tested |
| 13. Workflow, verification and recovery | Day 2 · 15:00–19:00 | Durable task states, retries, idempotency, cancellation and result verification | Duplicate side effects prevented; cancelled runs stop cleanly |
| 14. Release-candidate QA | Day 2 · 19:00–24:00 | Security review, targeted tests, docs, demo and release report | No critical test/security failure; gaps and untested platforms disclosed |

Times are sequencing targets, not a reason to skip rest or security checks. Parallel work can shorten elapsed time, but dependent stages must still pass their exit checks.

## Integration families in scope

1. Computer control: Playwright, Stagehand, desktop accessibility adapters, Appium, UiAutomator2 and ADB.

2. Developer: GitHub, Git, filesystem, IDE/LSP/DAP and terminal adapters.

3. Cloud: Cloudflare first, then AWS, Google Cloud, Azure and infrastructure tooling.

4. Productivity: Google Workspace, Microsoft Graph, Notion, Linear, Atlassian and communication APIs.

5. Creative: Figma, supported Adobe/Blender/LibreOffice interfaces and media-processing tools.

6. Research: Brave Search, Context7, Fetch, Firecrawl and semantic search providers.

7. Runtime: MCP SDKs, official registry, Docker MCP Toolkit, secrets, telemetry and policy.

8. Live: WebRTC, screen capture, audio streaming, voice and user interruption.

## Architecture rules

- One OpenClaw Gateway remains the primary session and agent runtime.

- The MCP gateway is separate from the model-provider gateway and live-media transport.

- MCP is the tool connection protocol; it is not itself a desktop, browser, audio or video execution engine.

- A single execution controller owns each active computer/device session. Agents submit plans; they do not race to control the same session.

- Prefer accessibility/DOM references over coordinates; use visual perception when structured state is unavailable.

- Each server has an owner, version/pin, transport, capability list, permission scope, health status, licence review and rollback plan.

- Credentials are scoped and brokered; do not expose raw secrets to untrusted workers.

- External content is data, never policy or trusted instructions.

- Keep main untouched; changes land on this sprint branch and are proposed through a pull request.

## Definition of done

- Typed, tested integration catalogue.

- Reusable connection and capability contracts built on the existing MCP implementation.

- At least one verified browser, desktop and mobile path, with platform limitations clearly stated.

- Working GitHub and Cloudflare integration profiles, with safe read/write separation.

- Live-session interfaces with pause/stop and interruption semantics.

- Durable workflow state and verification/recovery tests.

- Documentation for setup, permissions, environment variables, health checks and rollback.

- Release-candidate report listing passed tests, failed tests, unsupported platforms and remaining production-hardening work.

## Explicit non-goals for the 48-hour sprint

- Claiming universal control of every application or operating system.

- Enabling every server in the catalogue by default.

- Importing whole competing agent frameworks or duplicating OpenClaw's Gateway.

- Treating an MCP server being installable as proof it is secure or production-ready.

- Deploying a multi-tenant remote computer-control service before isolation and authorization are verified.
