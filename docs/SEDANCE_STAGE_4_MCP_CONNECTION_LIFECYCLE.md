# SEDANCE Stage 4 — MCP Connection Lifecycle Integration

## Decision

SEDANCE will use the existing Gateway-managed MCP client lifecycle. No second generic MCP client, transport manager, OAuth store, catalog cache, retry loop or hot-reload mechanism will be introduced.

The existing runtime already supports:

- stdio, SSE and Streamable HTTP server definitions;

- configuration validation and enable/disable state;

- Gateway-owned connection and OAuth credentials;

- server health inspection, `doctor`, live `probe` and tool discovery;

- include/exclude tool filters;

- cached tool catalogs and background recovery;

- connection retirement and hot reload when definitions change;

- bounded initialization and exponential-backoff recovery;

- outbound MCP client mode and the separate inbound `openclaw mcp serve` mode.

The relevant source-of-truth documentation is `docs/tools/mcp.md`, `docs/cli/mcp.md` and the schema in `src/config/zod-schema.mcp-server.ts`.

## Connection flow

```text
SEDANCE Integration Catalogue
        |
        v
Operator chooses an integration
        |
        v
Gateway mcp.servers configuration
        |
        +--> stdio process
        |
        +--> Streamable HTTP / SSE endpoint
        |
        v
Gateway connection + OAuth/secret owner
        |
        v
MCP initialize + capability/tool listing
        |
        v
Tool filter + tool policy + sandbox gate
        |
        v
Agent tool inventory
        |
        v
Policy-checked tool call
        |
        v
Structured result / error / recovery guidance
```

## Registry boundaries

| Registry / client | Owner | Use |
| --- | --- | --- |
| Gateway `mcp.servers` | Gateway | General external MCP servers consumed by eligible agent runs |
| `openclaw mcp serve` | Gateway | Inbound MCP server bridge for external MCP clients |
| mcporter registry | mcporter | Separate MCP server inventory; not silently merged with `mcp.servers` |
| CUA Driver MCP client | Desktop computer adapter | Fixed local CUA driver toolset; not a general server registry |
| Native plugin-declared MCP servers | Plugin runtime | Plugin-owned provider integrations and credentials |

## SEDANCE responsibilities added around the existing lifecycle

1. Maintain a curated integration catalogue with stable IDs, platform support, connection type, capability summaries and security notes.

2. Present the required transport and authentication setup without copying secrets into catalogue metadata.

3. Map discovered MCP tool listings into the SEDANCE capability contract.

4. Show connection state separately from catalogue status: candidate, configured, authenticated, reachable, discovered, enabled and policy-allowed are different states.

5. Route calls through the existing Gateway tool inventory and policy layers.

6. Display actionable diagnostics from the existing doctor/probe lifecycle without exposing headers, tokens, environment values or raw sensitive server output.

## Non-goals

- Do not launch a second MCP client for servers already managed by the Gateway.

- Do not duplicate OAuth token refresh, catalog caching, reconnection, hot reload or retry/backoff.

- Do not infer that a saved server is reachable.

- Do not treat discovered tools as automatically authorized.

- Do not route media streams through MCP.

- Do not merge the specialised CUA Driver MCP client into the generic registry.

## Stage 4 exit criteria

- [x] Existing outbound MCP lifecycle and transports documented.

- [x] Inbound MCP server mode distinguished from outbound connections.

- [x] Separate mcporter and CUA registries documented.

- [x] SEDANCE extension points identified without duplicating connection ownership.

- [ ] Runtime probe and authentication tests for selected third-party servers remain part of integration-specific QA.
