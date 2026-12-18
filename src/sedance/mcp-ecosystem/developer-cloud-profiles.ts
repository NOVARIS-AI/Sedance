import type { McpServerConfig } from "../../config/types.mcp.js";

export interface GitHubMcpProfileOptions {
  readonly dockerCommand?: string;
}

/**
 * Official GitHub MCP Server, using its built-in github.com OAuth flow.
 *
 * Docker is required. Read-only mode is enabled in the container environment,
 * and the OAuth callback is published only on loopback. The profile is
 * disabled until an operator reviews and enables it.
 */
export function createGitHubMcpServerProfile(
  options: GitHubMcpProfileOptions = {},
): { readonly serverId: "github"; readonly config: McpServerConfig } {
  const command = options.dockerCommand === undefined ? "docker" : options.dockerCommand.trim();
  if (!command) throw new TypeError("GitHub MCP Docker command must be non-empty");

  return {
    serverId: "github",
    config: {
      enabled: false,
      command,
      args: [
        "run",
        "-i",
        "--rm",
        "-p",
        "127.0.0.1:8085:8085",
        "-e",
        "GITHUB_OAUTH_CALLBACK_PORT",
        "-e",
        "GITHUB_READ_ONLY",
        "-e",
        "GITHUB_TOOLSETS",
        "ghcr.io/github/github-mcp-server",
      ],
      env: {
        GITHUB_OAUTH_CALLBACK_PORT: "8085",
        GITHUB_READ_ONLY: "1",
        GITHUB_TOOLSETS: "default",
      },
      transport: "stdio",
      connectionTimeoutMs: 20_000,
      requestTimeoutMs: 60_000,
      supportsParallelToolCalls: false,
    },
  };
}

/**
 * Cloudflare's hosted API MCP server. OAuth is per-requester so a future
 * multi-user SEDANCE deployment does not share one operator's Cloudflare
 * identity across all sessions.
 */
export function createCloudflareMcpServerProfile(): {
  readonly serverId: "cloudflare-api";
  readonly config: McpServerConfig;
} {
  return {
    serverId: "cloudflare-api",
    config: {
      enabled: false,
      url: "https://mcp.cloudflare.com/mcp",
      transport: "streamable-http",
      auth: "oauth",
      oauth: { identity: "per-requester" },
      connectionTimeoutMs: 20_000,
      requestTimeoutMs: 90_000,
      supportsParallelToolCalls: false,
    },
  };
}
