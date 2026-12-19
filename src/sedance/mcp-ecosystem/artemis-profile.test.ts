import { describe, expect, it } from "vitest";

import { McpServerSchema } from "../../config/zod-schema.mcp-server.js";
import {
  ARTEMIS_MCP_TOOL_NAMES,
  ARTEMIS_UPSTREAM_COMMIT,
  ARTEMIS_UPSTREAM_REPOSITORY,
  createArtemisMcpServerProfile,
  getArtemisToolPolicy,
  getArtemisToolCallPolicy,
  assertArtemisToolCallPolicy,
  normalizeArtemisMcpTool,
} from "./artemis-profile.js";

describe("ARTEMIS MCP profile", () => {
  it("creates a valid disabled local stdio profile with an explicit host directory", () => {
    const profile = createArtemisMcpServerProfile({
      workingDirectory: "/opt/sedance/artemis",
      pythonCommand: "/opt/sedance/artemis/.venv/bin/python",
    });

    expect(profile.serverId).toBe("artemis");
    expect(() => McpServerSchema.parse(profile.config)).not.toThrow();
    expect(profile.config).toMatchObject({
      enabled: false,
      command: "/opt/sedance/artemis/.venv/bin/python",
      args: ["-m", "mcp_server"],
      cwd: "/opt/sedance/artemis",
      transport: "stdio",
      supportsParallelToolCalls: false,
      toolFilter: { include: ARTEMIS_MCP_TOOL_NAMES },
      codex: { defaultToolsApprovalMode: "prompt" },
    });
    expect(profile.config.env).toMatchObject({
      PYTHONUNBUFFERED: "1",
      PYTHONPATH: "/opt/sedance/artemis",
    });
  });

  it("rejects missing host paths and empty executable names", () => {
    expect(() => createArtemisMcpServerProfile({ workingDirectory: " " }))
      .toThrow(/workingDirectory/);
    expect(() => createArtemisMcpServerProfile({
      workingDirectory: "/opt/artemis",
      pythonCommand: " ",
    })).toThrow(/Python command/);
  });

  it("keeps the five upstream tools explicitly allowlisted", () => {
    expect(ARTEMIS_MCP_TOOL_NAMES).toEqual([
      "mobile_run_task",
      "mobile_manage_task",
      "mobile_get_device_state",
      "mobile_inspect_trace",
      "mobile_diagnose",
    ]);
  });

  it("requires confirmation for delegated execution, task changes and self-healing diagnostics", () => {
    expect(getArtemisToolPolicy("mobile_run_task")).toEqual({
      permission: "sensitive",
      effect: "execute",
      confirmation: "always",
    });
    expect(getArtemisToolPolicy("mobile_manage_task")).toEqual({
      permission: "write",
      effect: "write",
      confirmation: "always",
    });
    expect(getArtemisToolPolicy("mobile_diagnose")).toEqual({
      permission: "sensitive",
      effect: "execute",
      confirmation: "always",
    });
  });

  it("classifies observation and trace inspection as reads", () => {
    expect(getArtemisToolPolicy("mobile_get_device_state")).toEqual({
      permission: "read",
      effect: "read",
      confirmation: "policy",
    });
    expect(getArtemisToolPolicy("mobile_inspect_trace")).toEqual({
      permission: "read",
      effect: "read",
      confirmation: "policy",
    });
  });

  it("does not silently accept unknown upstream tools", () => {
    expect(getArtemisToolPolicy("mobile_unknown")).toBeUndefined();
  });
  it("normalizes an advertised ARTEMIS tool into the shared capability contract", () => {
    expect(normalizeArtemisMcpTool({
      name: "mobile_run_task",
      title: "Run mobile task",
      description: "Start an asynchronous Android task",
      inputSchema: { type: "object", properties: { task_desc: { type: "string" } } },
    })).toMatchObject({
      id: "mcp:artemis:mobile_run_task",
      integrationId: "artemis",
      source: "mcp",
      channel: "gateway-mcp",
      permission: "sensitive",
      effect: "execute",
      confirmation: "always",
    });
  });

  it("rejects upstream tools that are not in the reviewed allowlist", () => {
    expect(normalizeArtemisMcpTool({ name: "new_upstream_tool" })).toBeUndefined();
  });
  it("pins the reviewed upstream repository revision", () => {
    expect(ARTEMIS_UPSTREAM_REPOSITORY).toBe("https://github.com/google/artemis");
    expect(ARTEMIS_UPSTREAM_COMMIT).toMatch(/^[a-f0-9]{40}$/);
  });

  it("applies action-aware policy to ARTEMIS tool calls", () => {
    expect(getArtemisToolCallPolicy("mobile_manage_task", { action: "status" }))
      .toMatchObject({ permission: "read", effect: "read", confirmation: "policy" });
    expect(getArtemisToolCallPolicy("mobile_manage_task", { action: "stop" }))
      .toMatchObject({ permission: "write", effect: "write", confirmation: "always" });
    expect(getArtemisToolCallPolicy("mobile_diagnose", {}))
      .toMatchObject({ permission: "read", effect: "read", confirmation: "policy" });
    expect(getArtemisToolCallPolicy("mobile_diagnose", { attempt_fix: true }))
      .toMatchObject({ permission: "sensitive", effect: "execute", confirmation: "always" });
    expect(getArtemisToolCallPolicy("mobile_diagnose", { launch_avd: "Pixel_API_35" }))
      .toMatchObject({ permission: "sensitive", effect: "execute", confirmation: "always" });
  });
  it("fails closed for ARTEMIS actions requiring interactive Gateway approval", () => {
    expect(() => assertArtemisToolCallPolicy("mobile_get_device_state", {})).not.toThrow();
    expect(() => assertArtemisToolCallPolicy("mobile_manage_task", { action: "status" })).not.toThrow();
    expect(() => assertArtemisToolCallPolicy("mobile_run_task", {
      task_desc: "Open settings",
      device_serial: "emulator-5554",
    })).toThrow(/blocked until an interactive Gateway approval/i);
    expect(() => assertArtemisToolCallPolicy("mobile_manage_task", {
      action: "stop",
      trace_id: "trace-1",
    })).toThrow(/blocked until an interactive Gateway approval/i);
    expect(() => assertArtemisToolCallPolicy("mobile_diagnose", {
      attempt_fix: true,
    })).toThrow(/blocked until an interactive Gateway approval/i);
    expect(() => assertArtemisToolCallPolicy("unreviewed_tool", {})).toThrow(/Unreviewed ARTEMIS MCP tool/);
  });

});
