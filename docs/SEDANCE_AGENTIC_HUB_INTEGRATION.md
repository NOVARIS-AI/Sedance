# SEDANCE Agentic Hub: two-source integration

## Decision

Use both upstream collections through one SEDANCE-owned catalog and orchestration layer:

- [artubss/SKILLS-CLAUDE-CODE](https://github.com/artubss/SKILLS-CLAUDE-CODE): specialist agent definitions plus a large skills library. Its README advertises 400+ agents, 1,044+ skills, 341 commands and 13 MCP servers.
- [msitarzewski/agency-agents](https://github.com/msitarzewski/agency-agents): deliverable-oriented specialist personas, team divisions and runbooks. Its repository documents an OpenClaw conversion/install target.

Do not fork either source's runtime into SEDANCE. Keep upstream content as versioned source material; SEDANCE owns discovery, policy, task planning, delegation, execution, audit and result synthesis.

## Fast path

1. Sparse-clone only the agent and skill directories from both repositories.
2. Record the exact upstream commit for reproducibility.
3. Parse Markdown metadata and compute SHA-256 content hashes.
4. Build one searchable catalog with source, category, description and content location.
5. Mark all imported definitions untrusted, disabled and review-required by default.
6. Approve selected definitions and expose only approved skills/workspaces to OpenClaw.
7. Use the existing OpenClaw sub-agent runtime and SEDANCE workflow/task contracts for delegated execution. Do not launch every agent at once.

## Initial importer

Run from the SEDANCE repository:

    node scripts/sedance-agentic-hub/sync-sources.mjs
    node scripts/sedance-agentic-hub/sync-sources.mjs --refresh
    node scripts/sedance-agentic-hub/sync-sources.mjs --dry-run

The importer stores sparse source checkouts under ~/.openclaw/agentic-hub/sources and writes a catalog to ~/.openclaw/agentic-hub/catalog.json. Use --cache-dir and --output to override those paths.

The importer does not execute upstream scripts, install dependencies, activate prompts, or grant tools. It skips symlinks and Markdown files larger than 256 KiB, records source commits and hashes, and keeps imported definitions quarantined. This prevents prompt instructions from becoming executable authority merely because they were downloaded.

## Runtime design

### Registry and retrieval

Treat the catalog as metadata, not as a prompt dump. Search by task intent, skill tags, specialty, source and declared requirements. Load only the small set of selected definitions for a task. Preserve source identity and content hashes in every execution record.

### Team planner

Represent a task as a dependency graph (DAG). A planner creates bounded work packages; a router selects one lead and a small set of specialists. Independent work can run concurrently, dependent work waits for verified outputs, and a reviewer checks the combined result. Enforce per-run concurrency, time, token and tool budgets.

### Execution

Use OpenClaw's native agent and sub-agent capabilities rather than starting a new model process per catalog entry. Give each specialist a restricted workspace, explicit skill allowlist and minimum required tools. SEDANCE's workflow controller remains responsible for run state, approvals, retries, cancellation and audit events; extend it for bounded parallel steps rather than creating a second workflow engine.

### Skydive and consequential actions

Skydive is the supervised computer-use surface, not a way to bypass tool policy. Keep computer/device actions behind SEDANCE's existing approval gates, paired-host checks, sandbox boundaries and action allowlists. Require a real user approval for consequential actions.

## Phased delivery

- Phase 1 (this change): source manifest, sparse importer, normalized catalog metadata, provenance hashes, quarantine defaults and importer tests.
- Phase 2: catalog search API/UI, approval workflow, source refresh status and explicit enable/disable controls.
- Phase 3: native OpenClaw specialist workspaces, sub-agent routing, bounded parallel DAG execution, shared task context and result verification.
- Phase 4: Skydive handoff, live progress, recovery, budgets, evaluation and end-to-end tests.

A catalog entry is not counted as a working autonomous agent until it has a compatible runtime identity, an allowed tool set, a successful execution test and a verified result path.
