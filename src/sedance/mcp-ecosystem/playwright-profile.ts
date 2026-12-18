import type { McpServerConfig } from "../../config/types.mcp.js";

export interface PlaywrightMcpProfileOptions {
  /** Keep each browser session isolated and ephemeral by default. */
  readonly isolated?: boolean;
  /** Command resolved by the Gateway host. */
  readonly command?: string;
}

/**
 * Build an opt-in configuration for Microsoft's official Playwright MCP.
 *
 * This returns a disabled Gateway MCP definition. The caller must present it
 * to an operator and explicitly save/enable it through the Gateway config
 * flow. It never installs packages or mutates the active configuration.
 */
export function createPlaywrightMcpServerProfile(
  options: PlaywrightMcpProfileOptions = {},
): { readonly serverId: "playwright"; readonly config: McpServerConfig } {
  const command = options.command === undefined ? "npx" : options.command.trim();
  if (!command) {
    throw new TypeError("Playwright MCP command must be non-empty");
  }
  const isolated = options.isolated !== false;

  return {
    serverId: "playwright",
    config: {
      enabled: false,
      command,
      args: [
        "--yes",
        "@playwright/mcp@latest",
        ...(isolated ? ["--isolated"] : []),
      ],
      transport: "stdio",
      connectionTimeoutMs: 15_000,
      requestTimeoutMs: 60_000,
      supportsParallelToolCalls: false,
    },
  };
}
