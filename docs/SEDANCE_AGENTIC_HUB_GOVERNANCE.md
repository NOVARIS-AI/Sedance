# Agentic Hub catalog governance

This layer adds searchable discovery and explicit review decisions without executing imported content.

## Search

Import sources first, then use the exported `searchCatalog(catalog, query, { kind, source })` helper. Matching is case-insensitive AND search over identity, name, description, slug and source path.

## Approval state

`setCatalogApproval` records a human reviewer, optional reason, timestamp, decision and exact SHA-256 content hash. `isEntryApproved` returns true only when the current catalog entry hash exactly matches the approved hash. A source refresh that changes content therefore invalidates the old approval automatically.

Persist state separately from the generated catalog with `readGovernance` and `writeGovernanceAtomic`. Governance writes use a same-directory temporary file and mode 0600 before atomic rename.

## Security boundary

- Importing never activates an agent or skill.
- Approval is metadata only; it does not grant tools, credentials, network access or execution authority.
- Runtime adapters must independently enforce tool allowlists, workspace isolation, resource budgets and user approval for consequential actions.
- A changed hash, missing approval, malformed identity or untrusted metadata mismatch fails closed.
- Do not treat imported Markdown as executable code or trusted system instructions.

This is the catalog-governance foundation. It does not claim a user-facing web UI or production runtime activation endpoint.
