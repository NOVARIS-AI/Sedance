import { describe, expect, it } from "vitest";

import { McpServerSchema } from "../../config/zod-schema.mcp-server.js";
import { createCloudflareMcpServerProfile, createGitHubMcpServerProfile } from "./developer-cloud-profiles.js";
import { createFigmaMcpServerProfile, createContext7McpServerProfile } from "./productivity-design-research-profiles.js";
import { createPlaywrightMcpServerProfile } from "./playwright-profile.js";

describe("SEDANCE known MCP profiles against Gateway schema", () => {
  const profiles = [
    ["playwright", createPlaywrightMcpServerProfile().config],
    ["github", createGitHubMcpServerProfile().config],
    ["cloudflare-api", createCloudflareMcpServerProfile().config],
    ["context7", createContext7McpServerProfile().config],
    ["figma", createFigmaMcpServerProfile().config],
  ] as const;

  it.each(profiles)("%s profile matches the Gateway MCP schema", (_name, config) => {
    expect(() => McpServerSchema.parse(config)).not.toThrow();
  });

  it("keeps every generated profile disabled until explicit operator activation", () => {
    for (const [, config] of profiles) {
      expect(config.enabled).toBe(false);
    }
  });
});
