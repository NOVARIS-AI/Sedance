import { describe, expect, it } from "vitest";

import {
  createContext7McpServerProfile,
  createFigmaMcpServerProfile,
  getGoogleWorkspaceMcpEndpoint,
} from "./productivity-design-research-profiles.js";

describe("productivity, design and research MCP profiles", () => {
  it("creates a disabled Context7 OAuth profile", () => {
    expect(createContext7McpServerProfile()).toMatchObject({
      serverId: "context7",
      config: {
        enabled: false,
        url: "https://mcp.context7.com/mcp/oauth",
        transport: "streamable-http",
        auth: "oauth",
        oauth: { identity: "per-requester" },
      },
    });
  });

  it("keeps Figma disabled and records the provider allowlist requirement", () => {
    expect(createFigmaMcpServerProfile()).toMatchObject({
      serverId: "figma",
      config: {
        enabled: false,
        url: "https://mcp.figma.com/mcp",
        transport: "streamable-http",
        auth: "oauth",
        oauth: { identity: "per-requester" },
      },
      activationNote: expect.stringContaining("approves SEDANCE"),
    });
  });

  it("exposes the official Google Workspace MCP endpoints", () => {
    expect(getGoogleWorkspaceMcpEndpoint("gmail")).toBe("https://gmailmcp.googleapis.com/mcp/v1");
    expect(getGoogleWorkspaceMcpEndpoint("calendar")).toBe("https://calendarmcp.googleapis.com/mcp/v1");
    expect(getGoogleWorkspaceMcpEndpoint("drive")).toBe("https://drivemcp.googleapis.com/mcp/v1");
  });
});
