# SEDANCE Agentic Hub live runtime

The native `agentic_hub` tool is registered in `src/agents/openclaw-tools.ts` alongside the native session tools. It reuses the exact `sessions_spawn`, `agents_wait`, and `subagents` tool instances created for the current agent session. It does not construct an unauthenticated Gateway client or call private spawn internals.

## Runtime prerequisites

- SEDANCE's native swarm/collector tools must be available for the current agent. The default swarm configuration is enabled; an agent-level `tools.swarm.enabled: false` removes the collector tool and therefore the Agentic Hub tool.
- Run the source importer once:
  `node scripts/sedance-agentic-hub/sync-sources.mjs`
- The importer writes `~/.openclaw/agentic-hub/catalog.json`.
- The live tool reads `catalog.json`, `governance.json`, and `agent-mappings.json` from `~/.openclaw/agentic-hub/`. Override the directory for both the administration CLI and live runtime with `SEDANCE_AGENTIC_HUB_DIR`.

## Review and native agent mapping

Imported entries start untrusted and disabled. Search the catalog:

```sh
node scripts/sedance-agentic-hub/admin.mjs search research
```

Approve an exact content hash after reviewing its source and contents:

```sh
node scripts/sedance-agentic-hub/admin.mjs approve agency-agents:agent:frontend-developer --reviewer operator --reason "Reviewed source and scope"
```

Map the imported definition to an already configured native SEDANCE agent ID. This does not create an agent or grant it tools:

```sh
node scripts/sedance-agentic-hub/admin.mjs map agency-agents:agent:frontend-developer frontend-specialist
```

Disable a mapping or revoke approval:

```sh
node scripts/sedance-agentic-hub/admin.mjs unmap agency-agents:agent:frontend-developer
node scripts/sedance-agentic-hub/admin.mjs disable agency-agents:agent:frontend-developer --reviewer operator --reason "Review revoked"
```

The mapping file is JSON keyed by catalog entry ID:

```json
{
  "agency-agents:agent:frontend-developer": {
    "runtimeAgentId": "frontend-specialist",
    "enabled": true
  }
}
```

A mapping is accepted only when the matching catalog entry is an agent and its current SHA-256 hash has an enabled governance approval. A catalog refresh that changes the hash invalidates the prior approval.

## Calling the native tool

The parent agent can first discover available specialists and inspect the hub:

```json
{ "action": "search", "query": "security review", "kind": "agent" }
```

```json
{ "action": "status" }
```

Search results include each catalog entry's approval state and native mapping. Imported descriptions are untrusted metadata; the parent should use the entry ID only after checking its source and review state.

The parent agent calls `agentic_hub` with `action: "run"` (or omits action) and a plan ID plus one to twelve tasks. Each task includes a unique ID, approved `agentEntryId`, objective, and optional dependency IDs. The planner rejects unknown agents, skills, unapproved hashes, disabled mappings, invalid dependencies, cycles, excessive concurrency and out-of-range timeouts.

Example tool arguments:

```json
{
  "planId": "website-review-01",
  "maxParallel": 3,
  "runTimeoutSeconds": 180,
  "tasks": [
    {
      "id": "ux",
      "agentEntryId": "agency-agents:agent:frontend-developer",
      "objective": "Review the interface for accessibility and usability."
    },
    {
      "id": "security",
      "agentEntryId": "agency-agents:agent:security-engineer",
      "objective": "Review the proposed architecture for security risks."
    },
    {
      "id": "synthesis",
      "agentEntryId": "agency-agents:agent:technical-writer",
      "objective": "Compare the verified UX and security findings and prepare a concise report.",
      "dependsOn": ["ux", "security"]
    }
  ]
}
```

Tasks without dependencies run in bounded parallel batches. Dependent tasks receive bounded excerpts of their upstream verified findings as untrusted data and are released only after every dependency has an explicit successful, non-empty native completion. Any failed, cancelled or unverifiable task blocks downstream work. The result includes labelled specialist findings; the parent agent remains responsible for reconciling evidence and uncertainty before presenting a final answer.

## Security and operational boundaries

- The hub dispatches through the already registered native tool objects in the current tool-execution scope. The native tools retain Gateway caller identity, session ownership, policy and approval checks.
- Child sessions use isolated context and a required sandbox. Each mapped native agent keeps its existing per-agent tool allowlist.
- Imported Markdown is metadata and untrusted task context only. It is never evaluated as code or promoted to system authority.
- Imported skills are searchable and reviewable but are not automatically activated or converted into agents.
- Approval is hash-bound; mappings are separate from approval and can be disabled independently.
- No secrets are copied into catalog or mapping files. Governance and mapping files are written with restrictive file permissions by the CLI.
- The hub does not silently approve agents, create native agents, grant capabilities, or autonomously operate a user's desktop/phone. Skydive device-control tasks remain subject to their own interactive approvals.

## Validation

The execution workflow checks planner, coordinator, adapter and governance tests and syntax-checks the administration CLI. Full repository CI, CodeQL and OpenGrep remain release gates; passing the focused Agentic Hub workflow alone is not permission to merge the stacked PR chain.
