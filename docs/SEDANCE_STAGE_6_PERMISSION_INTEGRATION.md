# SEDANCE Stage 6 — Permission and Safety Integration Map

## Rule

SEDANCE uses one orchestration-level permission vocabulary, but it does not replace the enforcement point owned by each execution runtime. A capability descriptor is metadata, never an authorization token.

## Existing enforcement points

| Surface | Existing enforcement | SEDANCE integration rule |
| --- | --- | --- |
| Configured MCP servers | Gateway tool profiles, allow/deny, per-server tool filters, sandbox tool allowlist and supported MCP approval modes | Every call must pass Gateway policy. Discovery alone never grants execution |
| Desktop CUA | Fixed driver tool allowlist, exact observed window target, observation revisions/snapshot IDs, confirmation gate for consequential actions and protected credential fields | Keep per-action confirmation in the CUA adapter; never trust an orchestration boolean by itself |
| Built-in computer tool | Provider capability descriptors, target/frame references, host/node authority and action-specific refusals | Execute only actions advertised by the selected provider and bound to fresh observations |
| Android UI | Paired-node eligibility, explicit node selection when ambiguous, latest snapshot ID and confirmation for state-changing actions | Require pairing and accessibility capability; preserve snapshot freshness and action confirmation |
| Node commands | Pairing approval scopes, command allowlists, idempotency keys and node capability advertisements | Do not create implicit device trust or bypass node pairing |
| Terminal / exec | Host policy, sandbox isolation, allowlists, approvals, per-session process ownership and stop behavior | Treat shell execution as a separate high-impact execution channel |
| Secrets | Gateway secret providers/SecretRefs, secret redaction and constrained secret egress | Catalogue stores variable names/scopes only, never secret values |
| Browser | Managed isolated profile, browser control API protections, SSRF policy, profile isolation and user handoff | Keep personal browser attachment opt-in; inspect and re-observe before acting |
| Agent delegation | Session separation, tool restrictions, concurrency and child-run stop/recovery | Specialist agents submit tasks to one session controller; they do not race the same device |

## Capability metadata semantics

The Stage 5 capability contract classifies each action using:

- permission class: discover, read, write, execute or sensitive;

- effect class: none, read, write, execute or unknown;

- confirmation mode: never, policy or always;

- execution channel: Gateway MCP, desktop CUA, computer, Android node, browser, direct API or live media.

MCP annotations are remote-server hints. A `readOnlyHint` can inform display and routing but does not bypass Gateway authorization. A `destructiveHint` is conservatively marked sensitive and confirmation-always. Unannotated tools remain execution-capable and policy-gated.

## Cross-cutting safeguards

1. One execution controller owns each active device/browser session.

2. All observed UI references are short-lived and tied to the exact current observation.

3. Untrusted page, app, document and tool output is data, not system policy.

4. Credentials are scoped to the integration and never exposed to planner prompts unnecessarily.

5. Read and write permissions are separated wherever the provider supports it.

6. Consequential actions require the owning runtime's approval flow.

7. Cancellation and global stop are propagated to active sessions and child tasks.

8. Audit events record the requesting agent, capability, target, policy decision, result and verification outcome without recording secret values.

## Not yet claimed

This map does not prove every external MCP server is safe, nor that every existing approval path covers every integration. New API adapters and workflow engines must implement their own authorization and side-effect controls before being enabled.
