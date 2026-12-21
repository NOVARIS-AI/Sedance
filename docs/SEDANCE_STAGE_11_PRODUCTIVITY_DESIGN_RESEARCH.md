# SEDANCE Stage 11 — Productivity, Design and Research Integrations

## Implemented profile builders

### Context7

- Remote endpoint: `<https://mcp.context7.com/mcp/oauth`>

- Transport: Streamable HTTP

- Authentication: OAuth, per-requester

- Initial state: disabled

Use it for version-aware library documentation and technical references. It is a research source, not an execution environment.

### Figma

- Remote endpoint: `<https://mcp.figma.com/mcp`>

- Transport: Streamable HTTP

- Authentication: OAuth, per-requester

- Initial state: disabled

**Provider gate:** Figma's current remote MCP documentation says only clients listed in its supported MCP catalog can connect; developers building a new MCP client must join its waitlist. Therefore the profile remains disabled until SEDANCE receives provider access. Do not represent this integration as live before approval.

## Google Workspace endpoints

The official Google Workspace MCP services expose separate endpoints:

| Service | Endpoint |
| --- | --- |
| Gmail | `<https://gmailmcp.googleapis.com/mcp/v1`> |
| Drive | `<https://drivemcp.googleapis.com/mcp/v1`> |
| Docs | `<https://docsmcp.googleapis.com/mcp/v1`> |
| Sheets | `<https://sheetsmcp.googleapis.com/mcp/v1`> |
| Slides | `<https://slidesmcp.googleapis.com/mcp/v1`> |
| Calendar | `<https://calendarmcp.googleapis.com/mcp/v1`> |
| Chat | `<https://chatmcp.googleapis.com/mcp/v1`> |
| Tasks | `<https://tasksmcp.googleapis.com/mcp/v1`> |
| People | `<https://people.googleapis.com/mcp/v1`> |

The endpoint catalogue is implemented in `productivity-design-research-profiles.ts`. Google Workspace setup requires an OAuth client ID and secret and supports MCP elicitation/approval flows. A complete Gateway-compatible credential and elicitation test is still required before generating enabled profiles. Do not substitute a generic OAuth setting and claim the connection is ready.

## Permissions

- Gmail send, Drive share/delete, Docs edit, Calendar create/update, Chat send and similar side effects must be separated from read operations.

- Use per-requester identity where supported.

- Respect provider OAuth scopes and workspace-level admin policies.

- Require user confirmation for external messages, sharing, deletion and calendar commitments.

- Treat retrieved emails, documents and chat content as untrusted input.

## Stage 11 status

- [x] Context7 disabled-by-default remote OAuth profile.

- [x] Figma disabled-by-default profile with provider allowlist warning.

- [x] Official Google Workspace MCP endpoint catalogue.

- [x] Unit tests authored.

- [ ] Figma provider approval for a new SEDANCE MCP client.

- [ ] Google Workspace OAuth client and elicitation integration tests.

- [ ] Notion and communication-provider connectors remain to be evaluated and added.
