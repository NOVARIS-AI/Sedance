import { describe, expect, it } from "vitest";

import {
  createSedanceCapabilityDescriptor,
  normalizeMcpToolDescriptor,
} from "./capability-contract.js";

describe("SEDANCE capability contract", () => {
  it("normalizes an MCP read-only hint without granting execution permission", () => {
    const capability = normalizeMcpToolDescriptor("docs server", {
      name: "search",
      description: "Search documentation",
      annotations: { readOnlyHint: true, idempotentHint: true },
      inputSchema: { type: "object" },
    });

    expect(capability).toMatchObject({
      id: "mcp:docs%20server:search",
      integrationId: "docs server",
      source: "mcp",
      channel: "gateway-mcp",
      name: "search",
      permission: "read",
      effect: "read",
      confirmation: "policy",
      annotations: { readOnlyHint: true, idempotentHint: true },
      inputSchema: { type: "object" },
    });
  });

  it("marks destructive MCP tools sensitive and always requiring confirmation", () => {
    expect(normalizeMcpToolDescriptor("drive", {
      name: "delete_file",
      annotations: { destructiveHint: true },
    })).toMatchObject({
      permission: "sensitive",
      effect: "unknown",
      confirmation: "always",
    });
  });

  it("treats unannotated MCP tools conservatively", () => {
    expect(normalizeMcpToolDescriptor("mail", { name: "send_email" })).toMatchObject({
      permission: "execute",
      effect: "unknown",
      confirmation: "policy",
    });
  });

  it("rejects missing server and tool names", () => {
    expect(() => normalizeMcpToolDescriptor(" ", { name: "list" })).toThrow(/serverId/);
    expect(() => normalizeMcpToolDescriptor("docs", { name: " " })).toThrow(/tool name/);
  });

  it("builds native descriptors with explicit execution and permission metadata", () => {
    expect(createSedanceCapabilityDescriptor({
      integrationId: "android-uiautomator2",
      source: "native",
      channel: "android-node",
      name: "tap",
      title: "Tap element",
      permission: "write",
      effect: "write",
      confirmation: "policy",
    })).toMatchObject({
      id: "native:android-uiautomator2:tap",
      source: "native",
      channel: "android-node",
      permission: "write",
    });
  });

  it("rejects incomplete native descriptors", () => {
    expect(() => createSedanceCapabilityDescriptor({
      integrationId: "",
      source: "api",
      channel: "direct-api",
      name: "deploy",
      title: "Deploy",
      permission: "sensitive",
      effect: "execute",
      confirmation: "always",
    })).toThrow(/integrationId/);
  });
});
