import type { McpServerConfig } from "../../config/types.mcp.js";
import { normalizeMcpToolDescriptor, type McpToolDefinitionLike, type SedanceCapabilityDescriptor } from "./capability-contract.js";

/**
 * ARTEMIS exposes a delegated Android agent. Keep its powerful task runner
 * opt-in and make the host location explicit; generating this profile never
 * installs ARTEMIS or starts a process.
 */
export const ARTEMIS_UPSTREAM_REPOSITORY = "https://github.com/google/artemis";
/** Reviewed upstream main revision at the time of this integration pass. */
export const ARTEMIS_UPSTREAM_COMMIT = "351ca8422f7b5b54e80a9c1ce03a222e02415b6b";

export const ARTEMIS_MCP_TOOL_NAMES = [
  "mobile_run_task",
  "mobile_manage_task",
  "mobile_get_device_state",
  "mobile_inspect_trace",
  "mobile_diagnose",
] as const;

export type ArtemisMcpToolName = (typeof ARTEMIS_MCP_TOOL_NAMES)[number];

export interface ArtemisMcpServerProfileOptions {
  /** Absolute path to the reviewed ARTEMIS checkout on the Gateway host. */
  readonly workingDirectory: string;
  /** Python executable from the ARTEMIS environment (venv recommended). */
  readonly pythonCommand?: string;
}

/**
 * Build a disabled-by-default local stdio profile for the official ARTEMIS
 * MCP server. The caller must review the checkout and explicitly enable it.
 */
export function createArtemisMcpServerProfile(
  options: ArtemisMcpServerProfileOptions,
): { readonly serverId: "artemis"; readonly config: McpServerConfig } {
  const workingDirectory = options.workingDirectory.trim();
  if (!workingDirectory) {
    throw new TypeError("ARTEMIS workingDirectory must be non-empty");
  }
  const command = options.pythonCommand === undefined
    ? "python"
    : options.pythonCommand.trim();
  if (!command) {
    throw new TypeError("ARTEMIS Python command must be non-empty");
  }

  return {
    serverId: "artemis",
    config: {
      enabled: false,
      command,
      args: ["-m", "mcp_server"],
      cwd: workingDirectory,
      env: {
        PYTHONUNBUFFERED: "1",
        PYTHONPATH: workingDirectory,
      },
      transport: "stdio",
      connectionTimeoutMs: 30_000,
      requestTimeoutMs: 120_000,
      supportsParallelToolCalls: false,
      toolFilter: { include: [...ARTEMIS_MCP_TOOL_NAMES] },
      // Defense in depth for Codex projections; this does not replace SEDANCE's
      // own confirmation gate at the Gateway tool invocation boundary.
      codex: { defaultToolsApprovalMode: "prompt" },
    },
  };
}

/**
 * Conservative static policy for ARTEMIS's advertised tools.
 *
 * The Gateway still applies its normal per-call policy. These classifications
 * are metadata, not a substitute for explicit approval of task dispatch.
 */
export function getArtemisToolPolicy(name: string): {
  readonly permission: "read" | "write" | "sensitive";
  readonly effect: "read" | "write" | "execute" | "unknown";
  readonly confirmation: "policy" | "always";
} | undefined {
  switch (name) {
    case "mobile_get_device_state":
    case "mobile_inspect_trace":
      return { permission: "read", effect: "read", confirmation: "policy" };
    case "mobile_manage_task":
      return { permission: "write", effect: "write", confirmation: "always" };
    case "mobile_run_task":
    case "mobile_diagnose":
      // run_task delegates multi-step device control; diagnose may self-heal
      // host/device state when attempt_fix is requested.
      return { permission: "sensitive", effect: "execute", confirmation: "always" };
    default:
      return undefined;
  }
}


/**
 * Resolve policy for an individual call, where the action arguments are
 * available. The static descriptor remains conservative; this function
 * distinguishes read-only status/observation calls from mutations.
 */
export function getArtemisToolCallPolicy(
  name: string,
  args: Readonly<Record<string, unknown>> = {},
): {
  readonly permission: "read" | "write" | "sensitive";
  readonly effect: "read" | "write" | "execute" | "unknown";
  readonly confirmation: "policy" | "always";
} | undefined {
  switch (name) {
    case "mobile_get_device_state":
    case "mobile_inspect_trace":
      return { permission: "read", effect: "read", confirmation: "policy" };
    case "mobile_run_task":
      return { permission: "sensitive", effect: "execute", confirmation: "always" };
    case "mobile_manage_task":
      return args.action === "status"
        ? { permission: "read", effect: "read", confirmation: "policy" }
        : { permission: "write", effect: "write", confirmation: "always" };
    case "mobile_diagnose":
      return args.attempt_fix === true ||
        typeof args.launch_avd === "string" ||
        args.verify_credentials === true
        ? { permission: "sensitive", effect: "execute", confirmation: "always" }
        : { permission: "read", effect: "read", confirmation: "policy" };
    default:
      return undefined;
  }
}

/**
 * Enforce the ARTEMIS call policy at the Gateway boundary. Until the
 * interactive approval bridge is available, calls marked "always" fail
 * closed; read-only observation and status calls remain available.
 */
export function assertArtemisToolCallPolicy(
  name: string,
  args: Readonly<Record<string, unknown>> = {},
): void {
  const policy = getArtemisToolCallPolicy(name, args);
  if (!policy) {
    throw new TypeError(`Unreviewed ARTEMIS MCP tool: ${name}`);
  }
  if (policy.confirmation === "always") {
    throw new Error(
      `ARTEMIS tool "${name}" is blocked until an interactive Gateway approval is granted; no approval bridge is currently configured.`,
    );
  }
}

/**
 * Normalize only the five reviewed ARTEMIS tools into SEDANCE's shared
 * capability catalogue. Unknown tools are rejected even if upstream adds
 * them later; updating the allowlist requires a code review.
 */
export function normalizeArtemisMcpTool(
  tool: McpToolDefinitionLike,
): SedanceCapabilityDescriptor | undefined {
  const policy = getArtemisToolPolicy(tool.name);
  if (!policy) {
    return undefined;
  }
  const descriptor = normalizeMcpToolDescriptor("artemis", tool);
  return {
    ...descriptor,
    permission: policy.permission,
    effect: policy.effect,
    confirmation: policy.confirmation,
  };
}
