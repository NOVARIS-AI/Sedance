import { Type } from "typebox";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { callAgentToolGatewayRequest } from "./in-process-gateway.js";
import { jsonResult, ToolInputError } from "./common.js";
import type { AnyAgentTool } from "./common.js";
import type { AgenticHubCatalogEntry, AgenticHubGovernance } from "../../../scripts/sedance-agentic-hub/catalog-governance.mjs";

// The .mjs modules are the same policy-checked planner/coordinator used by the
// Agentic Hub scripts and CI tests.
// @ts-ignore -- checked-in ESM implementation; runtime executes it as native ESM.
import { searchCatalog, isEntryApproved } from "../../../scripts/sedance-agentic-hub/catalog-governance.mjs";
// @ts-ignore -- checked-in ESM implementation; runtime executes it as native ESM.
import { buildAgenticHubPlan } from "../../../scripts/sedance-agentic-hub/native-dispatch.mjs";
// @ts-ignore -- checked-in ESM implementation; runtime executes it as native ESM.
import { executeAgenticHubPlan } from "../../../scripts/sedance-agentic-hub/native-execution-coordinator.mjs";
// @ts-ignore -- checked-in ESM implementation; runtime executes it as native ESM.
import { createOpenClawAgenticHubAdapters } from "../../../scripts/sedance-agentic-hub/openclaw-native-adapters.mjs";

type HubBinding = {
  catalog: { schemaVersion: 1; entries: Array<Record<string, unknown>> };
  governance: AgenticHubGovernance;
  agentMappings: Record<string, { runtimeAgentId: string; enabled: boolean }>;
};

const AgenticHubCatalogSchema = Type.Object({
  query: Type.Optional(Type.String({ maxLength: 160 })),
  kind: Type.Optional(Type.Union([Type.Literal("agent"), Type.Literal("skill")])),
  source: Type.Optional(Type.String({ maxLength: 120 })),
  limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 30 })),
});

const AgenticHubSchema = Type.Object({
  tasks: Type.Array(Type.Object({
    id: Type.String({ minLength: 1, maxLength: 96 }),
    agentEntryId: Type.String({ minLength: 1, maxLength: 180 }),
    objective: Type.String({ minLength: 1, maxLength: 6000 }),
    dependsOn: Type.Optional(Type.Array(Type.String({ minLength: 1, maxLength: 96 }), { maxItems: 12 })),
  }), { minItems: 1, maxItems: 12 }),
  maxParallel: Type.Optional(Type.Integer({ minimum: 1, maximum: 4 })),
  runTimeoutSeconds: Type.Optional(Type.Integer({ minimum: 1, maximum: 300 })),
});

export async function readAgenticHubBinding(value: unknown): Promise<HubBinding> {
  let source = value;
  if (!source) {
    const root = join(homedir(), ".openclaw", "agentic-hub");
    const readJson = async (envName: string, fallback: string) =>
      JSON.parse(await readFile(process.env[envName] || join(root, fallback), "utf8")) as unknown;
    try {
      const [catalog, governance, mappings] = await Promise.all([
        readJson("SEDANCE_AGENTIC_HUB_CATALOG", "catalog.json"),
        readJson("SEDANCE_AGENTIC_HUB_GOVERNANCE", "governance.json"),
        readJson("SEDANCE_AGENTIC_HUB_MAPPINGS", "agent-mappings.json"),
      ]);
      const mappingRecord = mappings && typeof mappings === "object" && !Array.isArray(mappings)
        ? mappings as Record<string, unknown>
        : {};
      source = { catalog, governance, agentMappings: mappingRecord.agents ?? mappingRecord };
    } catch (error) {
      throw new ToolInputError(
        "Agentic Hub files are not ready. Import agents, review/approve them, and configure native mappings under ~/.openclaw/agentic-hub. " +
        (error instanceof Error ? error.message : String(error)),
      );
    }
  }
  if (!source || typeof source !== "object" || Array.isArray(source)) {
    throw new ToolInputError("Agentic Hub is not configured for this SEDANCE runtime.");
  }
  const binding = source as Partial<HubBinding>;
  if (
    binding.catalog?.schemaVersion !== 1 ||
    !Array.isArray(binding.catalog.entries) ||
    binding.governance?.schemaVersion !== 1 ||
    !binding.governance.approvals ||
    typeof binding.governance.approvals !== "object" ||
    !binding.agentMappings ||
    typeof binding.agentMappings !== "object"
  ) {
    throw new ToolInputError("Agentic Hub catalog, reviewer approvals or native-agent mappings are missing.");
  }
  return binding as HubBinding;
}

function unwrapToolDetails(value: unknown, toolName: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(toolName + " returned no structured result");
  }
  const result = value as Record<string, unknown>;
  if (result.ok !== true) {
    const error = result.error;
    const message = error && typeof error === "object" && "message" in error
      ? String((error as { message?: unknown }).message)
      : toolName + " was denied by the Gateway";
    throw new Error(message);
  }
  const output = result.output;
  if (output && typeof output === "object" && !Array.isArray(output)) {
    const details = (output as Record<string, unknown>).details;
    if (details && typeof details === "object" && !Array.isArray(details)) {
      return details as Record<string, unknown>;
    }
    return output as Record<string, unknown>;
  }
  throw new Error(toolName + " did not return structured tool details");
}

export function createAgenticHubTool(options: {
  binding?: unknown;
  agentId: string;
  sessionKey?: string;
}): AnyAgentTool {
  const invokeNativeTool = async (
    name: string,
    args: Record<string, unknown>,
    callOptions?: { signal?: AbortSignal },
  ) => {
    if (!options.sessionKey) {
      throw new ToolInputError("Agentic Hub requires an active Gateway session.");
    }
    const response = await callAgentToolGatewayRequest({
      method: "tools.invoke",
      params: {
        name,
        args,
        sessionKey: options.sessionKey,
        agentId: options.agentId,
      },
      signal: callOptions?.signal,
    });
    return unwrapToolDetails(response, name);
  };
  const adapters = createOpenClawAgenticHubAdapters({ invokeNativeTool });
  return {
    label: "Agentic Hub",
    name: "agentic_hub_run",
    description:
      "Delegate a bounded multi-specialist task to reviewer-approved imported agents. Each specialist runs as an isolated, sandbox-required native subagent through the current authorized Gateway session. Imported definitions never execute as code.",
    parameters: AgenticHubSchema,
    execute: async (_toolCallId, rawParams, signal) => {
      const params = rawParams as {
        tasks: Array<{ id: string; agentEntryId: string; objective: string; dependsOn?: string[] }>;
        maxParallel?: number;
        runTimeoutSeconds?: number;
      };
      const binding = await readAgenticHubBinding(options.binding);
      const plan = buildAgenticHubPlan({
        planId: randomUUID(),
        tasks: params.tasks,
        maxParallel: params.maxParallel,
        runTimeoutSeconds: params.runTimeoutSeconds,
        catalog: binding.catalog,
        governance: binding.governance,
        agentMappings: binding.agentMappings,
      });
      const execution = await executeAgenticHubPlan({ plan, ...adapters, signal });
      return jsonResult({
        status: execution.status,
        planId: execution.planId,
        results: execution.results,
        blockedTaskIds: execution.blockedTaskIds,
        ...(execution.deliverable ? { deliverable: execution.deliverable } : {}),
      });
    },
  };
}


/** Search approved/quarantined catalog metadata without exposing imported prompt bodies. */
export function createAgenticHubCatalogTool(options: { binding?: unknown }): AnyAgentTool {
  return {
    label: "Agentic Hub Catalog",
    name: "agentic_hub_catalog",
    description:
      "Search the imported specialist catalog by expertise, source or kind. Returns metadata and approval/mapping readiness only; it never exposes imported instructions or activates an agent.",
    parameters: AgenticHubCatalogSchema,
    execute: async (_toolCallId, rawParams) => {
      const params = rawParams as {
        query?: string;
        kind?: "agent" | "skill";
        source?: string;
        limit?: number;
      };
      const binding = await readAgenticHubBinding(options.binding);
      const matches: AgenticHubCatalogEntry[] = searchCatalog(binding.catalog, params.query ?? "", {
        ...(params.kind ? { kind: params.kind } : {}),
        ...(params.source ? { source: params.source } : {}),
      });
      const limit = params.limit ?? 20;
      const entries = matches.slice(0, limit).map((entry) => {
        const approved = isEntryApproved(entry, binding.governance);
        const mapping = binding.agentMappings[entry.id];
        const mapped = Boolean(mapping?.runtimeAgentId);
        const enabled = mapping?.enabled === true;
        return {
          id: entry.id,
          name: entry.name,
          description: typeof entry.description === "string" ? entry.description.slice(0, 600) : "",
          kind: entry.kind,
          source: entry.source,
          sourcePath: entry.sourcePath,
          approved,
          mapped,
          enabled,
          dispatchable: entry.kind === "agent" && approved && mapped && enabled,
        };
      });
      return jsonResult({
        status: "ok",
        query: params.query ?? "",
        totalMatches: matches.length,
        returned: entries.length,
        entries,
      });
    },
  };
}
