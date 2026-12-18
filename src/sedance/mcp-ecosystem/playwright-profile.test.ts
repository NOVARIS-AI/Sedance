import { describe, expect, it } from "vitest";

import { createPlaywrightMcpServerProfile } from "./playwright-profile.js";

describe("Playwright MCP profile", () => {
  it("creates a disabled, isolated stdio profile using the official package", () => {
    const profile = createPlaywrightMcpServerProfile();
    expect(profile.serverId).toBe("playwright");
    expect(profile.config).toMatchObject({
      enabled: false,
      command: "npx",
      args: ["--yes", "@playwright/mcp@latest", "--isolated"],
      transport: "stdio",
      supportsParallelToolCalls: false,
    });
  });

  it("allows an explicit host command and non-isolated session choice", () => {
    expect(createPlaywrightMcpServerProfile({
      command: "/usr/local/bin/npx",
      isolated: false,
    }).config).toMatchObject({
      enabled: false,
      command: "/usr/local/bin/npx",
      args: ["--yes", "@playwright/mcp@latest"],
    });
  });

  it("rejects an invalid command", () => {
    expect(() => createPlaywrightMcpServerProfile({ command: " " })).toThrow(/command/);
  });

  it("does not enable or install a server as a side effect", () => {
    const first = createPlaywrightMcpServerProfile();
    const second = createPlaywrightMcpServerProfile();
    expect(first.config.enabled).toBe(false);
    expect(second.config.enabled).toBe(false);
    expect(first.config).not.toBe(second.config);
  });
});
