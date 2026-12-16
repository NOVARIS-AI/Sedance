# SEDANCE — Phase 2 Capability Inventory & Integration Map

Date: 2026-12-16
Repository: NOVARIS-AI/Sedance
Branch: main
Base reviewed: 8f981362dd5a889a5d9364c6532a0b62f510f027

## Executive decision

SEDANCE already contains much of the software ecosystem we planned to add. The repository tree shows a substantial extension ecosystem: model-provider integrations, browser control, MCP-related extensions, memory backends, computer-use support, diagnostics exporters, and mobile companion apps.

The right next step is not to bulk-clone projects. It is to configure and validate existing capabilities, then add external projects only where a measured gap remains.

Architectural rule: one SEDANCE Gateway and capability registry. External software connects through documented plugin, MCP, protocol, or service boundaries. Do not merge a second competing agent runtime into the core.

## 1. Inventory evidence and limits

The recursive Git tree endpoint returned truncated=true, so the returned tree is not a complete count of all repository files. In the returned portion, 189 top-level extension directories and 25 package directories were visible. These are observed minimums, not asserted repository totals.

The inspected tree and manifests confirm:

- Model/provider extensions: LiteLLM, OpenRouter, Cloudflare AI Gateway, Hugging Face, OpenAI, Anthropic, Google, Groq, Cerebras, DeepSeek, Mistral, NVIDIA, Ollama, vLLM, and others.
- Browser/computer use: browser and cua-computer extensions, plus browser MCP contracts.
- MCP: mcp-relay, mcp-events, Hugging Face's optional Hub MCP server declaration, and platform MCP client/server support.
- Memory/knowledge: memory-core, memory-lancedb, memory-wiki, plus memory host SDK and context packages.
- Operations: OpenTelemetry and Prometheus diagnostics exporters, Vault SecretRef integration, and scheduler/automation support.
- Mobile: Android and iOS companion/node apps, including Android device capability handlers.
- Execution: Docker/Podman, SSH and OpenShell sandbox backend documentation, plus Crabbox-related components.

## 2. Capability matrix — what SEDANCE already has

| Capability | Existing implementation | Status / decision |
|---|---|---|
| Central agent runtime | OpenClaw Gateway, agent core, sessions, routing | Keep as the only core runtime |
| Model provider routing | Large provider extension catalogue; LiteLLM and OpenRouter | Already present; validate key ownership and routing UX |
| Cloudflare model gateway | cloudflare-ai-gateway extension | Already present; configure only with user-supplied credentials |
| Hugging Face | Inference Provider extension and optional Hub MCP server | Already present; inference and Hub OAuth are separate opt-ins |
| Browser automation | Dedicated isolated browser profile and browser tool | Already present; do not add another browser engine by default |
| Desktop computer use | Experimental cua-computer extension | Present but experimental; host-specific validation required |
| MCP interoperability | MCP client/server support, MCP Relay, MCP Events | Already present; test least-privilege grants |
| Persistent memory | Memory Core, LanceDB memory, Memory Wiki | Already present; choose one default owner |
| Scheduling | Built-in persisted automations/cron and MCP Events | Already present; no workflow engine needed for basic schedules |
| Mobile companion | Android and iOS nodes/apps | Already present; verify builds, pairing and permissions |
| Observability | OpenTelemetry and Prometheus extensions | Already present; decide minimal telemetry policy |
| Secrets | Core SecretRef support and Vault integration | Partially covered; assess hosted secret lifecycle |
| Sandboxed execution | Docker/Podman, SSH, OpenShell and Crabbox paths documented | Present; sandbox is not on by default |
| Third-party app connectors | MCP and channel/plugin framework | Extensible; evaluate connectors only for missing services |

### Important trust boundary

The inspected plugin architecture documentation says native plugins execute in the Gateway process and share its trust boundary. A native plugin is trusted code, not an isolated sandbox. Compatible bundles and MCP/service integrations have different execution boundaries.

SEDANCE must not automatically install or load arbitrary third-party native plugins. Use reviewed allowlists, pinned versions, permission scopes, and explicit operator approval.

## 3. Existing integration inventory

### Intelligence and model access

Existing extensions include LiteLLM, OpenRouter, Cloudflare AI Gateway, Hugging Face, OpenAI, Anthropic, Google, Groq, Cerebras, DeepSeek, Mistral, Ollama, vLLM and NVIDIA.

Decision: build a product-level provider/key inventory and routing policy around these existing integrations. Do not add another gateway such as Bifrost or New API until a reproducible test shows a missing feature such as per-user key isolation, spend limits, provider health routing, or API compatibility.

### Browser and computer use

Existing: dedicated browser plugin with a separate agent-controlled browser profile; browser tool contract and browser MCP paths; experimental CUA Computer extension.

Decision: start with the built-in isolated browser. Treat signed-in personal-browser access and desktop computer control as higher-risk, separately permissioned capabilities. Do not add Browser Use or Stagehand merely to duplicate ordinary navigation, snapshots, clicks, and typing.

### MCP and external tools

Existing: MCP client/server support; MCP Relay for remote MCP clients connecting to a Gateway; MCP Events for event-driven automations; Hugging Face Hub MCP declaration, disabled until configured and separately authenticated.

Decision: make MCP the preferred external-tool integration standard where it fits. Add a curated connector catalogue and per-connector permission screen; do not import an entire third-party integration runtime into the Gateway without a clear requirement.

### Memory and knowledge

Existing: Memory Core; Memory LanceDB; Memory Wiki.

Decision: define a single default memory owner and a documented migration/export path. Keep optional memory backends mutually exclusive where they claim the same ownership slot. Evaluate Mem0, Letta, Graphiti, or Cognee only against concrete benchmark gaps such as recall quality, user isolation, graph relationships, portability, and resource cost.

### Workflows and automation

Existing: persisted Gateway automations and scheduler; MCP Events for external event triggers; skills and tool orchestration.

Decision: use the built-in scheduler for reminders and recurring agent tasks. Evaluate Activepieces only when users need a broad visual integration builder or connector catalogue beyond the existing tool and MCP model.

### Security, secrets, and operations

Existing: SecretRef framework and Vault integration; OpenTelemetry and Prometheus diagnostics exporters; documented sandbox backends and tool policies.

Decision: implement safe defaults and deployment profiles before adding more infrastructure. The Gateway is a trusted control plane; do not treat it as a hostile multi-tenant boundary. For unrelated users, use separate Gateway/credential trust boundaries and isolated execution.

## 4. External software candidate register

These are candidates for later proof-of-fit review, not approved dependencies.

| Candidate | Potential value | Current decision | Reconsider only if |
|---|---|---|---|
| Composio | Managed third-party app connector catalogue | Evaluate later | MCP coverage and connector UX are insufficient |
| Activepieces | Visual workflow automation and integrations | Evaluate later | Native scheduler/MCP Events cannot cover a defined workflow |
| Browser Use / Stagehand | Specialized browser-agent abstractions | Defer | Built-in browser fails a documented browser-task benchmark |
| Mem0 / Letta / Graphiti / Cognee | Alternative memory architectures | Benchmark only | Current memory backends fail recall, isolation, or graph-memory tests |
| Infisical / OpenBao | Secret management alternatives | Defer | Vault/SecretRef cannot meet hosting and rotation requirements |
| Bifrost / New API | Model gateway alternatives | Defer | Existing LiteLLM/OpenRouter/provider routes fail required routing or key-isolation tests |
| Hermes Agent / NanoClaw / other agent runtimes | Alternative agent loops and runtimes | Do not merge into core | A separate isolated runtime is required for a specific execution mode |

Before adoption, record: canonical repository, maintainer activity, exact licence and notices, release/tag, dependency and supply-chain risk, deployment footprint, authentication model, data handling, security boundary, integration method, owner, rollback plan, and reproducible acceptance test.

## 5. Recommended SEDANCE architecture

    SEDANCE clients: Android / iOS / Web / Desktop
                         |
                         v
                   SEDANCE Gateway
          identity / pairing / session routing
          approval and policy checks / key routing
                 plugin and MCP registry
                         |
             +-----------+------------+
             |           |            |
             v           v            v
          Providers    Tools/MCP     Memory
          LiteLLM      Browser       Memory Core
          OpenRouter   MCP servers   LanceDB optional
          Hugging Face Integrations  Wiki optional
          Cloudflare   CUA gated
             |
             v
       Isolated execution services
       Docker / SSH / OpenShell / approved workers

    Operations: OpenTelemetry / Prometheus
    Secrets: SecretRef + approved vault provider

The Gateway owns identity, policy, routing, approvals, and capability discovery. External services receive only the credentials and permissions required for their task.

## 6. Integration priorities

### P0 — Before adding external software

1. Establish SEDANCE product identity and configuration without breaking upstream attribution.
2. Build a provider/key registry recording provider, key owner, allowed models, status, limits, and routing eligibility. Never expose secret values in UI or logs.
3. Establish a secure default execution profile: least privilege, sandboxed tool execution where supported, explicit approvals for sensitive actions, and no public Gateway exposure by default.
4. Define one default memory owner and account/session isolation.
5. Verify mobile companion builds and remote Gateway connection path.

### P1 — First useful integrations

1. Curated MCP connector catalogue with publisher, licence, requested scopes, and trust status.
2. Provider health checks and deterministic fallback rules across already-supported providers.
3. Browser task acceptance tests for read-only research and user-approved actions.
4. Memory recall/forget/export tests across separate user/agent scopes.
5. Observability dashboards with privacy-conscious redaction.

### P2 — Gap-driven external adoption

Only after P0/P1 tests show a real shortfall, pilot one external project at a time behind an adapter or separate service. Do not bulk-import repositories.

## 7. Acceptance criteria for Phase 2

- [x] Inventory core capabilities and existing extension families.
- [x] Identify overlapping candidate software and avoid duplicate runtimes.
- [x] Define integration boundaries and native-plugin trust risks.
- [x] Establish a prioritized gap-driven adoption backlog.
- [ ] Complete full tree pagination / directory inventory; recursive tree endpoint returned a truncated result.
- [ ] Run plugin inventory/doctor commands in a real checkout.
- [ ] Run provider, MCP, browser, memory, Android, and sandbox acceptance tests.
- [ ] Confirm current release licences and dependency health for any external candidate before adoption.

## 8. Phase 3 recommendation

Phase 3 should be the SEDANCE integration foundation, not a bulk software import. Implement the product-owned registry and policy layer that makes existing providers, MCP servers, browser tools, memory backends, and companion nodes discoverable and governable in one place. Once tested, choose the single highest-value missing external connector and pilot it without modifying the core runtime.
