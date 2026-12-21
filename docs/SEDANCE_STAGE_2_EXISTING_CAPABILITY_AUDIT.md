# SEDANCE Stage 2 — Existing Capability Audit

**Branch:** `sedance/14-stage-ecosystem-sprint`  
**Audit basis:** source and documentation inspection on this branch, including the existing MCP, browser, desktop, mobile, node, tools, security and orchestration implementations.

## Executive finding

SEDANCE is built on an OpenClaw-derived Gateway that already contains substantial ecosystem infrastructure. The sprint must extend and orchestrate those capabilities rather than build parallel MCP, browser, device, approval, workflow or agent runtimes.

A catalogue entry is not a live connection. An integration is only usable after its server/adapter is configured, authenticated, permitted, reachable and tested.

## Capability overlap matrix

| Ecosystem requirement | Existing implementation | Evidence in repository | Decision |
| --- | --- | --- | --- |
| MCP client and server | Gateway-managed outbound MCP server registry plus `openclaw mcp serve` | `docs/tools/mcp.md`, `docs/cli/mcp.md` | Reuse; do not create another generic MCP client |
| MCP transports | Stdio, SSE and Streamable HTTP; URL-mode elicitation and OAuth support | `docs/tools/mcp.md`, `src/config/zod-schema.mcp-server.ts` | Reuse transport lifecycle |
| MCP server lifecycle | Config validation, health/probe/doctor, catalog discovery/cache, hot reload, connection retirement, retry/backoff | `docs/tools/mcp.md`, `docs/cli/mcp.md` | Reuse; add SEDANCE catalogue metadata around it |
| MCP tool filtering | Include/exclude filters, tool profiles, allow/deny, sandbox gate | `docs/tools/mcp.md`, `docs/gateway/config-tools/tool-policy.md` | Reuse; never bypass policy |
| MCP credentials | Gateway-owned OAuth, per-requester identity options, secret references and redaction | `src/config/zod-schema.mcp-server.ts`, `docs/tools/mcp.md` | Reuse; do not store credentials in integration catalogue |
| MCP approvals | Configurable approval mode and persistent grants for supported Codex MCP calls | `docs/tools/mcp.md` | Reuse where applicable; do not assume every MCP tool is covered by the same approval path |
| MCP Apps | Optional sandboxed interactive views and plugin extensions | `docs/tools/mcp.md` | Reuse only when explicitly enabled and separately permissioned |
| Browser automation | Dedicated managed Chromium-family profile, browser control service, browser tool, profiles and browser handoff | `docs/tools/browser.md` | Reuse first-party browser runtime; add Playwright MCP only for complementary use cases |
| Browser isolation | Agent-only browser profile separate from personal browser; remote/hosted browser support and security controls | `docs/tools/browser.md` and linked browser docs | Reuse; do not attach personal browser by default |
| Desktop computer control | Built-in `computer` tool with provider capability descriptors, target/observation/delivery families and host/node routing | `docs/nodes/computer-use.md`, `src/agents/tools/computer-tool.ts` | Reuse unified computer contract |
| CUA Driver MCP | Dedicated stdio MCP client in `cua-desktop-tool.ts`; known tool allowlist, per-window observation cache, snapshot IDs and confirmation gate | `src/agents/tools/cua-desktop-tool.ts` | Reuse as a desktop driver adapter; do not treat it as a general MCP registry |
| Desktop safety | Fresh observation references, exact window targeting, background delivery, consequential-action confirmation and sensitive-field restrictions | `src/agents/tools/cua-desktop-tool.ts`, `docs/nodes/computer-use.md` | Preserve; add missing action support only through provider contracts and tests |
| Desktop platform adapters | macOS Peekaboo/CUA provider paths; Windows/Linux optional CUA plugin; paired node and cloud desktop support | `docs/nodes/computer-use.md` | Reuse; platform support remains provider-specific |
| Android control | `mobile-ui-tool` using paired Android node commands `mobile.ui.observe` and `mobile.ui.act`; accessibility snapshots and semantic refs | `src/agents/tools/mobile-ui-tool.ts` | Reuse as Android control path; test on actual Android host |
| Mobile device discovery | Paired node registry, capability and command checks, explicit selection when multiple eligible devices exist | `src/agents/tools/mobile-ui-tool.ts`, `src/agents/tools/nodes-tool.ts` | Reuse pairing and discovery |
| Node/device security | Pairing approval scopes, capability advertisement, command restrictions and idempotency keys | `src/agents/tools/nodes-tool.ts` | Reuse; never connect an arbitrary device implicitly |
| Terminal and code execution | Session-owned terminal tools, exec host policies, sandboxing, process lifecycle and execution approvals | `src/agents/tools/terminal-tool.ts`, `docs/tools/exec.md` | Reuse; external developer connectors remain separate |
| Secrets | Secrets tool and provider-backed SecretRef system; values are not readable back through metadata listing | `src/agents/tools/secrets-tool.ts` | Reuse; integration descriptors contain only required secret names/scopes |
| Tool permission policy | Profiles, groups, plugin/MCP allowlists, deny rules, sandbox tool gate and owner restrictions | `docs/gateway/config-tools/tool-policy.md` | Reuse as central authorization layer |
| Agent delegation | Native subagent sessions, delegation, concurrency and stop/recovery lifecycle | `docs/tools/subagents.md` | Reuse for specialist-agent coordination |
| Scheduled work | Native automation/cron capability and isolated scheduled runs | Tool policy references automation; existing cron tool is registered | Reuse for scheduling; durable workflow engine is an optional later integration |
| Web research | Built-in web search/fetch tools | `src/agents/tools/web-tools.ts` | Reuse; add external search providers only when they add coverage or quality |
| GitHub | Built-in GitHub identity/publish tools and GitHub plugin/tool group | `src/agents/tools/openclaw-tools.ts`, tool policy | Reuse available GitHub path; GitHub MCP is optional, not mandatory |
| Productivity/design providers | Plugin and MCP extension surfaces | MCP and plugin docs | Add verified provider adapters through existing extension surfaces |
| Live audio/video | Existing media/channel capabilities; no proof from this audit of a unified SEDANCE screen-and-audio WebRTC live-session product | Repository-level implementation not yet traced end-to-end | New integration work required; keep media transport separate from MCP |
| Unified workflow replay | No single universal cross-app workflow recorder/replayer was verified in this audit | Existing automation and task tools are not proof of UI workflow replay | New SEDANCE layer required |
| Evaluation/telemetry | Existing logs, diagnostics, tests and provider health paths; full end-to-end ecosystem evaluation is not yet verified | Source/docs inspected partially | Add ecosystem integration tests and explicit run telemetry |

## Important architectural distinctions

1. **Two MCP directions:** outbound `mcp.servers` lets SEDANCE/OpenClaw consume external servers; `openclaw mcp serve` lets external MCP clients consume Gateway-backed capabilities. They share the MCP domain but are different modes.

2. **More than one MCP registry exists:** the CLI docs distinguish the Gateway-managed `mcp.servers` registry from the separate mcporter registry. The sprint must not silently merge them or claim one inventory covers both.

3. **The CUA Driver MCP client is specialised:** `cua-desktop-tool.ts` starts a specific local driver process and calls a fixed tool allowlist. It is not a replacement for the Gateway's generic MCP connection manager.

4. **Browser control already exists:** the managed browser profile is isolated from the user's personal browser. Playwright MCP should be evaluated as an additional integration, not installed blindly as the browser foundation.

5. **Android control is paired-node based:** mobile UI actions require an eligible connected Android node advertising the required commands and capability. A catalogue entry does not give SEDANCE access to a phone.

6. **Approval semantics differ by tool family:** desktop CUA consequential actions, mobile UI state changes, exec host approvals and Codex MCP approvals have separate enforcement points. A single UI confirmation flag must never be treated as a universal authorization token.

7. **MCP is not media transport:** screen/audio/video streaming belongs in a live media layer; MCP remains the structured tool/resource/prompt protocol.

## Stage 2 exit criteria

- [x] Existing MCP client/server roles identified.

- [x] Existing transports, OAuth, discovery, health checks, hot reload and retry behavior identified.

- [x] Browser, desktop, Android and paired-node capabilities identified.

- [x] Existing approval, secrets and sandbox policy layers identified.

- [x] Duplicate-runtime risks recorded.

- [ ] Full test and runtime validation of each provider remains part of its implementation stage.

## Next implementation decision

Stage 4 should be an integration bridge over the existing Gateway MCP lifecycle, not a second client. Stage 5 should add a SEDANCE-level capability descriptor that normalizes MCP tools, native computer/mobile actions, direct API operations and media sessions while preserving their separate execution and authorization owners.
