import { describe, expect, it } from "vitest";

import {
  createCloudflareMcpServerProfile,
  createGitHubMcpServerProfile,
} from "./developer-cloud-profiles.js";

describe("developer and cloud MCP profiles", () => {
  it("creates a disabled GitHub profile with loopback OAuth and read-only mode", () => {
    const profile = createGitHubMcpServerProfile();
    expect(profile.serverId).toBe("github");
    expect(profile.config).toMatchObject({
      enabled: false,
      command: "docker",
      transport: "stdio",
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
    });
  });

  it("allows a custom Docker executable without enabling the server", () => {
    expect(createGitHubMcpServerProfile({ dockerCommand: "/usr/bin/docker" }).config).toMatchObject({
      enabled: false,
      command: "/usr/bin/docker",
    });
  });

  it("rejects a blank Docker executable", () => {
    expect(() => createGitHubMcpServerProfile({ dockerCommand: " " })).toThrow(/Docker command/);
  });

  it("creates a disabled Cloudflare remote MCP profile with per-requester OAuth", () => {
    const profile = createCloudflareMcpServerProfile();
    expect(profile.serverId).toBe("cloudflare-api");
    expect(profile.config).toMatchObject({
      enabled: false,
      url: "https://mcp.cloudflare.com/mcp",
      transport: "streamable-http",
      auth: "oauth",
      oauth: { identity: "per-requester" },
      supportsParallelToolCalls: false,
    });
  });
});
