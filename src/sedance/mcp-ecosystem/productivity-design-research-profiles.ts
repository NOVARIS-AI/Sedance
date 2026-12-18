import type { McpServerConfig } from "../../config/types.mcp.js";

/** Context7 remote documentation MCP with its OAuth-enabled endpoint. */
export function createContext7McpServerProfile(): {
  readonly serverId: "context7";
  readonly config: McpServerConfig;
} {
  return {
    serverId: "context7",
    config: {
      enabled: false,
      url: "https://mcp.context7.com/mcp/oauth",
      transport: "streamable-http",
      auth: "oauth",
      oauth: { identity: "per-requester" },
      connectionTimeoutMs: 15_000,
      requestTimeoutMs: 45_000,
      supportsParallelToolCalls: false,
    },
  };
}

/**
 * Figma's hosted remote MCP endpoint. Figma currently limits connections to
 * clients in its supported MCP catalog; new clients must obtain provider
 * access before enabling this profile.
 */
export function createFigmaMcpServerProfile(): {
  readonly serverId: "figma";
  readonly config: McpServerConfig;
  readonly activationNote: string;
} {
  return {
    serverId: "figma",
    config: {
      enabled: false,
      url: "https://mcp.figma.com/mcp",
      transport: "streamable-http",
      auth: "oauth",
      oauth: { identity: "per-requester" },
      connectionTimeoutMs: 15_000,
      requestTimeoutMs: 60_000,
      supportsParallelToolCalls: false,
    },
    activationNote: "Enable only after Figma approves SEDANCE as a supported MCP client.",
  };
}

export const GOOGLE_WORKSPACE_MCP_ENDPOINTS = {
  gmail: "https://gmailmcp.googleapis.com/mcp/v1",
  drive: "https://drivemcp.googleapis.com/mcp/v1",
  docs: "https://docsmcp.googleapis.com/mcp/v1",
  sheets: "https://sheetsmcp.googleapis.com/mcp/v1",
  slides: "https://slidesmcp.googleapis.com/mcp/v1",
  calendar: "https://calendarmcp.googleapis.com/mcp/v1",
  chat: "https://chatmcp.googleapis.com/mcp/v1",
  tasks: "https://tasksmcp.googleapis.com/mcp/v1",
  people: "https://people.googleapis.com/mcp/v1",
} as const;

export type GoogleWorkspaceMcpService = keyof typeof GOOGLE_WORKSPACE_MCP_ENDPOINTS;

export function getGoogleWorkspaceMcpEndpoint(service: GoogleWorkspaceMcpService): string {
  return GOOGLE_WORKSPACE_MCP_ENDPOINTS[service];
}
