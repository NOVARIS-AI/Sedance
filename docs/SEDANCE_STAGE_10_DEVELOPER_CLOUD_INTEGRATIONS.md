# SEDANCE Stage 10 — Developer and Cloud Connector Profiles

## Implemented profiles

The builders in `src/sedance/mcp-ecosystem/developer-cloud-profiles.ts` create opt-in Gateway MCP definitions. They do not install software, start containers, perform OAuth, write active configuration or deploy cloud resources.

### GitHub official MCP Server

- Official server image: `ghcr.io/github/github-mcp-server`

- Transport: stdio through Docker

- Authentication: official github.com OAuth flow

- Callback: published only on `127.0.0.1:8085`

- Default toolsets: `default`

- Read-only mode: enabled through `GITHUB_READ_ONLY=1`

- Initial state: disabled

- Parallel tool calls: disabled

The server's read-only mode prevents repository, issue and pull-request modifications even if a selected toolset includes write-capable tools. SEDANCE's own Gateway tool policies still apply.

SEDANCE already has a GitHub integration surface. Prefer that existing surface when it provides the required operation; use this MCP connector when the user explicitly connects it or when a consistent external MCP tool surface is useful.

### Cloudflare API MCP

- Remote endpoint: `<https://mcp.cloudflare.com/mcp`>

- Transport: Streamable HTTP

- Authentication: OAuth

- Identity: per-requester

- Initial state: disabled

- Parallel tool calls: disabled

The hosted Cloudflare API MCP uses Code Mode for broad API access. Its execute capability must be classified as an execution-capable integration and gated by the Gateway's policy and approval system. Do not expose unrestricted Cloudflare account writes merely because OAuth succeeded.

## Operator activation

1. Confirm the Gateway host supports the selected transport.

2. For GitHub, install and run Docker on the Gateway host and verify the loopback callback port is available.

3. Review the generated disabled profile in the Gateway MCP settings.

4. Enable only after the operator understands the granted account scope.

5. Complete the official OAuth flow.

6. Run Gateway MCP doctor/probe and inspect the discovered tool list.

7. Confirm GitHub remains read-only and Cloudflare tools are constrained by per-user authorization and SEDANCE policy.

8. Run harmless read-only smoke tests before allowing any write capability.

## Stage 10 status

- [x] Official GitHub MCP Docker profile implemented with read-only mode and loopback-only OAuth callback.

- [x] Cloudflare remote MCP profile implemented with per-requester OAuth.

- [x] Unit tests authored for disabled defaults, transport, OAuth and read-only settings.

- [ ] Install/enable and probe on a real Gateway host.

- [ ] Validate per-requester OAuth with multiple test identities.

- [ ] Add an explicit write-approval workflow before enabling write-capable GitHub or Cloudflare actions.

## References

- GitHub official MCP server and configuration: <https://github.com/github/github-mcp-server>

- GitHub server read-only mode and toolsets: <https://github.com/github/github-mcp-server#read-only-mode>

- Cloudflare API MCP and Code Mode: <https://developers.cloudflare.com/agent-setup/command-code/>

- Cloudflare remote MCP OAuth model: <https://developers.cloudflare.com/agents/model-context-protocol/guides/remote-mcp-server/>
