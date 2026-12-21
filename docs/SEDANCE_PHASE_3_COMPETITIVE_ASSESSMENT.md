# SEDANCE — Phase 3 Competitive Assessment & Improvement Blueprint

**Date:** 2026-12-16  
**Repository:** NOVARIS-AI/Sedance  
**Branch:** main  
**Assessment basis:** Phase 2 capability map plus current public project documentation and repositories.  
**Status:** Architecture assessment and implementation backlog; no external runtime or dependency added in this phase.

## Executive decision

OpenClaw remains the best current base for SEDANCE because it is already present in the repository and provides a product-shaped personal-assistant runtime: Gateway, channels, tools, skills, plugins, provider integrations, and companion nodes.

However, OpenClaw should not be treated as the best implementation of every subsystem. The strongest strategy is **OpenClaw as the host/runtime, with selected design patterns and optional services from specialist projects**. Do not merge whole competing agent frameworks into the core.

The comparison is qualitative and documentation-based. It is not a performance benchmark, security certification, or claim that one project is universally better.

## 1. Comparison set

| Project | Primary strength | What SEDANCE should learn/adopt | What not to do |
| --- | --- | --- | --- |
| OpenClaw | Integrated personal-assistant runtime, Gateway, channels, tools, plugins and device nodes | Keep as the central host and compatibility baseline | Assume every subsystem is best-in-class |
| LangGraph | Explicit stateful workflow graphs, durable checkpoints, resumability and human-in-the-loop control | Durable task state, resumable runs, visible approval/pause/resume semantics | Replace the whole Gateway with LangGraph |
| Letta | Persistent stateful agents, memory blocks, cross-conversation continuity and agent state management | Clear memory scopes, inspectable memory, durable state, memory export/import | Make a second memory system the default before testing existing Memory Core/LanceDB |
| Hermes Agent | Skill learning loop, persistent memory/session search, subagents and multiple execution backends | Skill lifecycle, learning review, session recall, configurable subagent limits and execution backends | Merge its independent agent loop into the OpenClaw core |
| Browser Use | Dedicated browser-agent harness using CDP, persistent REPL and MCP/CLI integration | Browser task benchmarks, reusable browser session, clear local-vs-hosted browser modes | Add it when built-in browser already passes the same tasks |
| n8n | Visual workflow canvas, broad app integrations, human approvals and workflow observability | Visual workflow authoring and connector discovery as an optional service | Treat it as OSI open source or embed its code without licence review; it uses a fair-code Sustainable Use License and separate Enterprise terms |
| AutoGen / CrewAI | Multi-agent conversation and role/crew orchestration patterns | Compare delegation, agent handoffs and team observability against existing subagents | Add a parallel orchestration framework without a measured need |

## 2. What the comparison says

### OpenClaw should remain the foundation

The current SEDANCE repository already contains OpenClaw's runtime and extension ecosystem. Replacing it would discard substantial existing work and create migration risk. Its broad integration surface is a major advantage for a mobile-connected personal assistant.

Its weakness is not that it lacks every feature; it is that a broad platform needs stronger product-level consistency across policy, memory, workflow state, provider selection, and capability discovery.

### Adopt LangGraph's strongest idea: durable, inspectable work

LangGraph's documented persistence model separates thread checkpoints from longer-lived stores. Its graph execution model supports resuming work after interruption and pausing for human input.

**SEDANCE improvement:** introduce a durable task/run record around long-running jobs:

- run ID, owner, agent, task summary and state;

- step/event history with timestamps;

- explicit waiting-for-approval and waiting-for-input states;

- safe resume/retry with idempotency keys for side effects;

- cancellation and timeout;

- user-visible progress without exposing private chain-of-thought.

Implement this using SEDANCE's existing persistence and Gateway conventions first. Evaluate LangGraph as a separate worker only if a complex graph workflow cannot be implemented cleanly through existing interfaces.

### Adopt Letta's strongest idea: memory that users can inspect and control

Letta documents persistent agent identity, memory blocks, and state shared across conversations. This is a useful product model, but SEDANCE already has Memory Core, LanceDB and Memory Wiki.

**SEDANCE improvement:**

- separate conversation memory, user-approved profile memory, project memory and shared agent knowledge;

- show where each memory came from and when it was last updated;

- let users inspect, correct, export and delete supported memory records;

- prevent cross-user and cross-agent leakage with explicit ownership checks;

- define retention, backup and migration contracts;

- test recall precision and stale-memory correction.

Do not add Letta as another default memory backend until it beats the existing backends on the same evaluation set.

### Adopt Hermes's strongest idea: a governed learning loop

Hermes describes agent-curated memory, session search, skill creation after complex tasks, skill improvement, subagents and multiple execution backends.

**SEDANCE improvement:**

- skills have draft, review, approved, active, deprecated and revoked states;

- an agent may propose a skill after a successful task, but cannot silently publish or grant it new permissions;

- skill changes are versioned and diffable, with rollback;

- skills carry provenance, supported runtime, requested permissions and test cases;

- session recall is searchable and scoped to the right owner;

- subagents have explicit budgets, timeouts, concurrency limits and permission inheritance rules.

The key lesson is a controlled feedback loop, not unrestricted self-modification.

### Adopt Browser Use's strongest idea: benchmark the browser, not the marketing

Browser Use documents a dedicated CDP-based browser agent, persistent REPL, local and hosted modes, and MCP integration. SEDANCE already has a built-in browser tool and browser MCP path.

**SEDANCE improvement:**

- create a fixed browser benchmark: navigation, search, extraction, pagination, file download, form fill with approval, and recovery from a stale page;

- measure success rate, task duration, token/tool cost and recovery rate;

- enforce domain allowlists, per-task permissions and isolated browser profiles;

- use a separate container/VM for untrusted browser tasks;

- add Browser Use as an optional adapter only if it materially outperforms the built-in browser on repeatable tests.

A browser URL allowlist alone is not a complete network sandbox.

### Adopt n8n's strongest idea: visual workflows as an optional product surface

n8n's repository describes a visual workflow canvas, broad integrations, approvals and observability. Its licence is fair-code (Sustainable Use License, with separate Enterprise terms), not a permissive OSI open-source licence.

**SEDANCE improvement:** design a SEDANCE-owned visual workflow experience over Gateway tools, scheduler and MCP. Keep n8n as a separately hosted optional integration only after its licence, deployment model, user limits and data flows are reviewed. Do not copy its source into SEDANCE under an assumption of unrestricted reuse.

## 3. SEDANCE target architecture

Keep one product control plane:

1. **Gateway/runtime:** OpenClaw foundation; sessions, channels, tools and agent execution.

2. **Identity and policy:** SEDANCE-owned identity, credential ownership, scopes, approvals and audit events.

3. **Capability registry:** providers, MCP servers, plugins, browser backends, memory backends, workflow workers and device nodes.

4. **Durable task service:** task lifecycle, checkpoints, pause/resume, retries, cancellation and progress events.

5. **Memory contract:** one selected default backend with scoped stores, inspect/export/delete and migrations.

6. **Skill lifecycle:** provenance, versioning, review, tests, permissions and rollback.

7. **Execution workers:** isolated services for untrusted code and browser work; separate trust boundary from Gateway.

8. **Clients:** Android, iOS, web and desktop clients using documented Gateway/client protocols.

9. **Observability:** traces, metrics and audit logs with secret and personal-data redaction.

External projects must connect through adapters or separate services. A third-party plugin executing inside the Gateway is trusted code and must be reviewed as such.

## 4. Prioritized improvement backlog

### P0 — Foundations before broad adoption

- [ ] Define SEDANCE identity/configuration while preserving OpenClaw attribution and upgrade compatibility.

- [ ] Provider/key inventory with key owner, provider, permitted models, status, limits and routing eligibility; never reveal secret values in UI/logs.

- [ ] Central capability manifest: ID, version, source, licence, permissions, health, execution boundary and rollback path.

- [ ] Explicit per-user/per-agent scopes and authorization checks for every tool, memory and connector.

- [ ] Secure execution profiles; approvals for sensitive actions; no public Gateway exposure by default.

- [ ] Durable task lifecycle with pause/resume, cancellation, idempotent retries and progress events.

### P1 — Borrow proven product patterns

- [ ] Inspectable memory scopes, provenance, correction, export and deletion.

- [ ] Governed skill lifecycle with approval, versioning, tests and rollback.

- [ ] Browser benchmark and isolated browser execution profile.

- [ ] MCP connector catalogue with publisher, source, licence, requested scopes and trust status.

- [ ] Subagent limits: budgets, timeouts, concurrency and permission inheritance.

- [ ] Mobile pairing, remote Gateway connection and approval-flow acceptance tests.

### P2 — Optional specialist pilots

- [ ] LangGraph worker pilot for one complex resumable workflow, if P0 task service is insufficient.

- [ ] Letta memory benchmark against the current SEDANCE memory backends.

- [ ] Hermes skill-learning/session-recall pattern prototype without importing its runtime.

- [ ] Browser Use adapter pilot only if it wins the browser benchmark.

- [ ] n8n external-service pilot only after fair-code licence and deployment review.

## 5. Acceptance tests and measurable gates

No candidate is adopted based on feature lists alone. Use the same tests before and after each pilot.

| Area | Minimum acceptance evidence |
| --- | --- |
| Task durability | Interrupt a multi-step task; resume without duplicating completed side effects |
| Human approval | Sensitive action pauses, shows a clear summary, and only proceeds after explicit approval |
| Memory isolation | User A's private memory is never retrievable by User B or another unauthorized agent |
| Memory quality | Recall precision/recall measured on a labelled test set; stale facts can be corrected |
| Skills | Proposed skill cannot activate until reviewed; rollback restores previous version |
| Browser | Repeatable task success, bounded permissions, isolated profile and recoverable failures |
| Provider routing | Deterministic eligibility/fallback; no key leakage; clear handling of rate limits and provider errors |
| Mobile | Pairing, reconnect, push/approval path and permission revocation verified on Android and iOS |
| Operations | Redacted traces, useful health checks, bounded resource use and documented rollback |

Set numerical performance targets only after collecting a baseline on the same hardware and test corpus. Do not invent benchmark scores.

## 6. Licence and supply-chain gate

Before any code or dependency is imported, record the exact repository URL, commit/tag, licence file and version, copyright notices, transitive dependencies, release activity, security advisories, data flows, credential handling, deployment requirements and rollback procedure.

Important distinction:

- MIT/Apache/BSD projects may generally be easier to reuse, subject to their exact notices and dependencies.

- Fair-code/source-available projects such as n8n are not interchangeable with permissive open-source licences.

- Hosted APIs and cloud-browser services have separate pricing, terms, data handling and retention policies even when a client library is open source.

## 7. References reviewed

- OpenClaw: <https://github.com/openclaw/openclaw> and <https://docs.openclaw.ai/>

- LangGraph persistence: <https://langchain-ai.github.io/langgraph/concepts/persistence/>

- LangGraph overview: <https://docs.langchain.com/oss/python/langgraph/overview>

- Letta stateful agents: <https://docs.letta.com/concepts/stateful-agents>

- Hermes Agent: <https://github.com/NousResearch/hermes-agent>

- Browser Use: <https://github.com/browser-use/browser-use>

- n8n repository and licence: <https://github.com/n8n-io/n8n>

## 8. Phase 3 completion status

- [x] Compare OpenClaw with specialist agent/workflow/memory/browser projects.

- [x] Identify transferable strengths without selecting a second core runtime.

- [x] Record architecture decisions and a prioritized improvement backlog.

- [x] Define measurable acceptance tests and licence gates.

- [ ] Implement P0 runtime changes.

- [ ] Execute baseline benchmarks and mobile acceptance tests.

- [ ] Approve any external dependency after proof-of-fit.

**Outcome:** OpenClaw remains SEDANCE's base, but it is no longer the unquestioned design reference for every subsystem. SEDANCE should borrow the best verified ideas from specialists and keep one coherent, secure product architecture.
