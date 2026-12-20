# SEDANCE Agent Library Hub

Status: integration design and source pinning; no third-party agent is enabled by this document alone.

## Goal

Make the two upstream libraries searchable and usable through one SEDANCE registry while keeping OpenClaw as the execution runtime. Do not create a second agent runtime and do not instantiate hundreds of agents for every request.

## Pinned upstream sources

| Source | Pinned revision | Upstream contents | License gate |
|---|---|---|---|
| artubss/SKILLS-CLAUDE-CODE | ac67ed85889b15fa9e784e2a93a83f8916870698 | README reports 400+ agents, 1,044+ skills, commands and MCP references | README advertises MIT, but a LICENSE file was not found during this audit. Verify the actual license and provenance of imported subtrees before copying or redistributing. |
| msitarzewski/agency-agents | dca2ec4dfad654e7e0b355786aa79566ecdeb7d1 | Specialist agent definitions and conversion/install scripts; README documents OpenClaw support | MIT |

Pins are deliberate: updates should be reviewed as dependency changes rather than silently following upstream HEAD.

## Fast integration design

1. **Index first, copy later.** Build a lightweight source index from the pinned repositories. Record source, relative path, revision, title, category, declared tools, supported runtime formats, license/provenance status and content hash. Do not copy entire libraries into every SEDANCE workspace.
2. **Normalize metadata, preserve originals.** Convert each source item into a SEDANCE Agent/Skill descriptor. Keep the original markdown immutable and retain its upstream path and hash. Do not merge two prompts just because their names are similar.
3. **Deduplicate by content and identity.** Exact SHA-256 matches become one indexed artifact with multiple provenance records. Similar names/descriptions are candidates for human review, not automatic deletion.
4. **Lazy materialization.** Search the registry first; materialize only the selected agent and its explicitly required skills into a per-task workspace. Cache materialized content by upstream revision and content hash.
5. **Use native OpenClaw execution.** Map compatible agent definitions to existing OpenClaw agent/workspace and sub-agent mechanisms. Map SKILL.md files to OpenClaw skill roots. Use SEDANCE's existing agent-directory registry, MCP runtime, durable task contracts and ARTEMIS policy boundary. Do not invent a parallel execution loop.
6. **Plan, delegate, verify.** One coordinator creates a typed task graph, selects a small specialist team, runs independent read-only/research subtasks concurrently, then joins and verifies outputs. Use sequential dependencies where later work requires earlier results. Return one or more deliverables with provenance and per-agent status.
7. **Bound execution.** Start with a conservative per-task concurrency limit (4 workers), bounded retries, deadlines, token/tool budgets and cancellation. Scale only after load tests. The registry can contain hundreds of definitions without running hundreds of model sessions.
8. **Fail closed.** Imported instructions are untrusted data. Static-scan and validate frontmatter, paths and referenced scripts; never execute an imported install hook or shell command during indexing. Give each agent only the tools it needs. Keep network, filesystem writes, device control and external side effects disabled unless separately authorized by SEDANCE policy. Consequential actions require the existing interactive approval path.
9. **Audit and update.** Record selected source IDs, pinned revisions, hashes, tool grants, approvals, worker outcomes and final verification. Upstream updates create a diff report and rerun compatibility/security checks before activation.

## Proposed implementation stages

- **Stage A — source inventory:** fetch both pinned trees, count valid definitions, parse formats, report duplicate IDs/hashes, license/provenance gaps and unsupported constructs. No execution.
- **Stage B — registry adapter:** implement typed descriptors, source adapters, deterministic index generation and search tests.
- **Stage C — lazy runtime bridge:** materialize approved agents/skills into isolated task workspaces and map them to existing OpenClaw runtime APIs.
- **Stage D — orchestration:** typed task graph, bounded parallel workers, coordinator join, cancellation, budgets and progress events.
- **Stage E — Skydive/ARTEMIS integration:** expose only policy-approved capabilities to agents; device and computer actions remain separately consent-gated.
- **Stage F — validation:** fixture tests, import reproducibility, prompt-injection fixtures, path traversal tests, secret-redaction tests, concurrency/cancellation tests, full typecheck/lint/CI and a human-reviewed end-to-end trial.

## Acceptance criteria

- Both upstream sources are pinned and reproducibly indexed.
- Every imported item has source URL/path, revision, hash and license status.
- Registry search returns compatible candidates without loading every prompt into model context.
- A task can select a small team, run independent workers concurrently, join results and produce a traceable deliverable.
- Untrusted imported content cannot grant itself tools or permissions.
- No agent can bypass Gateway/ARTEMIS policy, sandbox admission or interactive approval.
- Tests prove cancellation, timeouts, concurrency caps, deduplication and deterministic re-indexing.
- No claim of "400+ active agents" unless those definitions are actually imported, validated and executable in the supported runtime.

## Current boundary

This is an implementation plan and dependency pin record, not a completed integration. PR #3 remains the current SEDANCE sprint foundation. Keep this work on a separate branch until its checks and review pass.
