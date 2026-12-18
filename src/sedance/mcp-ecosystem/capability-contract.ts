/**
 * SEDANCE cross-adapter capability contract.
 *
 * This is descriptive metadata for orchestration and UI. It does not execute
 * tools, establish trust, or grant permission. The owning runtime (Gateway MCP,
 * computer, paired node, browser, API adapter or media engine) remains the
 * enforcement point for authorization and execution.
 */

export type SedanceCapabilitySource =
  | "mcp"
  | "native"
  | "api"
  | "media";

export type SedanceExecutionChannel =
  | "gateway-mcp"
  | "desktop-cua"
  | "computer"
  | "android-node"
  | "browser"
  | "direct-api"
  | "live-media";

export type SedancePermissionClass =
  | "discover"
  | "read"
  | "write"
  | "execute"
  | "sensitive";

export type SedanceEffectClass =
  | "none"
  | "read"
  | "write"
  | "execute"
  | "unknown";

export type SedanceConfirmationMode =
  | "never"
  | "policy"
  | "always";

export interface SedanceCapabilityDescriptor {
  readonly id: string;
  readonly integrationId: string;
  readonly source: SedanceCapabilitySource;
  readonly channel: SedanceExecutionChannel;
  readonly name: string;
  readonly title: string;
  readonly description?: string;
  readonly permission: SedancePermissionClass;
  readonly effect: SedanceEffectClass;
  readonly confirmation: SedanceConfirmationMode;
  readonly inputSchema?: Readonly<Record<string, unknown>>;
  readonly annotations?: Readonly<{
    readOnlyHint?: boolean;
    destructiveHint?: boolean;
    idempotentHint?: boolean;
    openWorldHint?: boolean;
  }>;
}

export interface McpToolDefinitionLike {
  readonly name: string;
  readonly title?: string;
  readonly description?: string;
  readonly inputSchema?: unknown;
  readonly annotations?: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readOptionalBoolean(
  value: Record<string, unknown>,
  key: string,
): boolean | undefined {
  return typeof value[key] === "boolean" ? value[key] as boolean : undefined;
}

function readAnnotations(value: unknown): SedanceCapabilityDescriptor["annotations"] {
  if (!isRecord(value)) return undefined;
  const annotations = {
    ...(readOptionalBoolean(value, "readOnlyHint") !== undefined
      ? { readOnlyHint: readOptionalBoolean(value, "readOnlyHint") }
      : {}),
    ...(readOptionalBoolean(value, "destructiveHint") !== undefined
      ? { destructiveHint: readOptionalBoolean(value, "destructiveHint") }
      : {}),
    ...(readOptionalBoolean(value, "idempotentHint") !== undefined
      ? { idempotentHint: readOptionalBoolean(value, "idempotentHint") }
      : {}),
    ...(readOptionalBoolean(value, "openWorldHint") !== undefined
      ? { openWorldHint: readOptionalBoolean(value, "openWorldHint") }
      : {}),
  };
  return Object.keys(annotations).length > 0 ? annotations : undefined;
}

/**
 * Convert an MCP tool listing into SEDANCE's common capability vocabulary.
 *
 * MCP annotations are hints supplied by the remote server, not proof of
 * safety. A read-only hint labels the capability as read-oriented but still
 * leaves it subject to Gateway policy. Destructive/unknown tools receive
 * conservative confirmation metadata.
 */
export function normalizeMcpToolDescriptor(
  serverId: string,
  tool: McpToolDefinitionLike,
): SedanceCapabilityDescriptor {
  const normalizedServerId = serverId.trim();
  const toolName = tool.name.trim();
  if (!normalizedServerId) {
    throw new TypeError("serverId must be a non-empty string");
  }
  if (!toolName) {
    throw new TypeError("MCP tool name must be a non-empty string");
  }

  const annotations = readAnnotations(tool.annotations);
  const destructive = annotations?.destructiveHint === true;
  const readOnly = annotations?.readOnlyHint === true;
  const inputSchema = isRecord(tool.inputSchema) ? tool.inputSchema : undefined;
  const title = typeof tool.title === "string" && tool.title.trim()
    ? tool.title.trim()
    : toolName;
  const description = typeof tool.description === "string" && tool.description.trim()
    ? tool.description.trim()
    : undefined;

  return {
    id: `mcp:${encodeURIComponent(normalizedServerId)}:${encodeURIComponent(toolName)}`,
    integrationId: normalizedServerId,
    source: "mcp",
    channel: "gateway-mcp",
    name: toolName,
    title,
    ...(description ? { description } : {}),
    permission: destructive ? "sensitive" : readOnly ? "read" : "execute",
    effect: destructive ? "unknown" : readOnly ? "read" : "unknown",
    confirmation: destructive ? "always" : "policy",
    ...(inputSchema ? { inputSchema } : {}),
    ...(annotations ? { annotations } : {}),
  };
}

/**
 * Construct a descriptor for a first-party/native/API/media capability.
 * The caller must explicitly provide its permission and effect classification.
 */
export function createSedanceCapabilityDescriptor(
  input: Omit<SedanceCapabilityDescriptor, "id"> & { readonly id?: string },
): SedanceCapabilityDescriptor {
  const integrationId = input.integrationId.trim();
  const name = input.name.trim();
  if (!integrationId) throw new TypeError("integrationId must be non-empty");
  if (!name) throw new TypeError("capability name must be non-empty");
  const id = input.id?.trim() || `${input.source}:${encodeURIComponent(integrationId)}:${encodeURIComponent(name)}`;
  if (!id) throw new TypeError("capability id must be non-empty");
  return { ...input, id, integrationId, name, title: input.title.trim() || name };
}
