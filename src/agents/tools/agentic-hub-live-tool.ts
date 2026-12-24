import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { Type } from "typebox";
import { buildAgenticHubPlan } from "../../../scripts/sedance-agentic-hub/native-dispatch.mjs";
import { executeAgenticHubPlan } from "../../../scripts/sedance-agentic-hub/native-execution-coordinator.mjs";
import { createOpenClawAgenticHubAdapters } from "../../../scripts/sedance-agentic-hub/openclaw-native-adapters.mjs";
import {
  isEntryApproved,
  readGovernance,
  searchCatalog,
} from "../../../scripts/sedance-agentic-hub/catalog-governance.mjs";
import { withNativeSubagentCollectorOwner } from "./agents-wait-tool.js";
import type { OpenClawConfig } from "../../config/types.openclaw.js";
import { jsonResult, ToolInputError, type AnyAgentTool } from "./common.js";

const AgenticHubSchema = Type.Object({
  action: Type.Optional(
    Type.Union([Type.Literal("search"), Type.Literal("status"), Type.Literal("run")]),
  ),
  query: Type.Optional(Type.String({ maxLength: 500 })),
  kind: Type.Optional(Type.Union([Type.Literal("agent"), Type.Literal("skill")])),
  source: Type.Optional(Type.String({ maxLength: 120 })),
  planId: Type.Optional(Type.String({ minLength: 1, maxLength: 96 })),
  tasks: Type.Optional(Type.Array(Type.Object({
    id: Type.String({ minLength: 1, maxLength: 96 }),
    agentEntryId: Type.String({ minLength: 1, maxLength: 256 }),
    objective: Type.String({ minLength: 1, maxLength: 6000 }),
    dependsOn: Type.Optional(
      Type.Array(Type.String({ minLength: 1, maxLength: 96 }), { maxItems: 12 }),
    ),
  }), { minItems: 1, maxItems: 12 })),
  maxParallel: Type.Optional(Type.Integer({ minimum: 1, maximum: 4 })),
  runTimeoutSeconds: Type.Optional(Type.Integer({ minimum: 1, maximum: 300 })),
});

type NativeTool = AnyAgentTool;
type HubOptions = {
  sessionsSpawnTool: NativeTool;
  agentsWaitTool: NativeTool;
  subagentsTool: NativeTool;
  agentSessionKey?: string;
  runSessionKey?: string;
  agentId: string;
  config?: OpenClawConfig;
  assertCurrent?: () => void;
  dataDir?: string;
};

function readDetails(result: unknown, label: string): Record<string, unknown> {
  if (!result || typeof result !== "object" || Array.isArray(result)) {
    throw new ToolInputError(label + " returned an invalid tool result.");
  }
  // SAFETY: Native tool output is validated as a non-array object before reading details.
  const details = (result as { details?: unknown }).details;
  if (!details || typeof details !== "object" || Array.isArray(details)) {
    throw new ToolInputError(label + " did not return structured details.");
  }
  // SAFETY: The details value is validated as a non-array object above.
  return details as Record<string, unknown>;
}

export function createAgenticHubLiveTool(options: HubOptions): AnyAgentTool {
  const dataDir = path.resolve(
    options.dataDir?.trim() ||
      process.env.SEDANCE_AGENTIC_HUB_DIR?.trim() ||
      path.join(homedir(), ".openclaw", "agentic-hub"),
  );
  let callSequence = 0;
  const nextCallId = (name: string) => "agentic-hub-" + name + "-" + (++callSequence);

  const invokeNativeTool = async (
    name: string,
    args: Record<string, unknown>,
    invokeOptions?: { signal?: AbortSignal },
  ) => {
    options.assertCurrent?.();
    invokeOptions?.signal?.throwIfAborted();
    const tool = name === "sessions_spawn"
      ? options.sessionsSpawnTool
      : name === "agents_wait"
        ? options.agentsWaitTool
        : name === "subagents"
          ? options.subagentsTool
          : undefined;
    if (!tool) throw new ToolInputError("Agentic Hub native tool is unavailable: " + name);
    const toolCallId = nextCallId(name);
    const execute = () => tool.execute(toolCallId, args, invokeOptions?.signal);
    const ownerSessionKeys = new Set(
      [options.runSessionKey, options.agentSessionKey].filter(
        (key): key is string => Boolean(key?.trim()),
      ),
    );
    if (name === "agents_wait" && ownerSessionKeys.size === 0) {
      throw new ToolInputError("Agentic Hub cannot collect results without the current parent session identity.");
    }
    const result = name === "agents_wait"
      ? await withNativeSubagentCollectorOwner(
          options.agentsWaitTool,
          toolCallId,
          {
            currentSessionKeys: ownerSessionKeys,
            currentAgentId: options.agentId,
            config: options.config,
            assertCurrent: () => {
              options.assertCurrent?.();
              invokeOptions?.signal?.throwIfAborted();
            },
          },
          execute,
        )
      : await execute();
    return readDetails(result, name);
  };

  const tool: AnyAgentTool = {
    label: "Agentic Hub",
    name: "agentic_hub",
    description:
      "Search the SEDANCE Agentic Hub specialist catalog, inspect hub status, or delegate a bounded multi-specialist plan to approved native agents. Tasks run in isolated, sandbox-required native subagent sessions; dependencies wait for verified successful results. Imported definitions are never executed as code.",
    parameters: AgenticHubSchema,
    interruptible: true,
    execute: async (_toolCallId, rawArgs, signal) => {
      // SAFETY: The registered TypeBox schema validates rawArgs before execute runs.
      const args = rawArgs as {
        action?: "search" | "status" | "run";
        query?: string;
        kind?: "agent" | "skill";
        source?: string;
        planId?: string;
        tasks?: Array<{ id: string; agentEntryId: string; objective: string; dependsOn?: string[] }>;
        maxParallel?: number;
        runTimeoutSeconds?: number;
      };
      options.assertCurrent?.();
      const [catalogText, governance] = await Promise.all([
        readFile(path.join(dataDir, "catalog.json"), "utf8"),
        readGovernance(path.join(dataDir, "governance.json")),
      ]);
      let catalog: unknown;
      let mappings: Record<string, { runtimeAgentId: string; enabled: boolean }>;
      try {
        catalog = JSON.parse(catalogText);
        mappings = JSON.parse(await readFile(path.join(dataDir, "agent-mappings.json"), "utf8"));
      } catch (error) {
        if (args.action === "search" || args.action === "status") {
          mappings = {};
        } else {
          throw new ToolInputError(
            "Agentic Hub setup is incomplete. Sync the catalog and create agent-mappings.json first. " +
            (error instanceof Error ? error.message : String(error)),
          );
        }
      }
      const action = args.action ?? "run";
      if (action === "search") {
        const entries = searchCatalog(catalog, args.query ?? "", {
          ...(args.kind ? { kind: args.kind } : {}),
          ...(args.source ? { source: args.source } : {}),
        }).slice(0, 50);
        return jsonResult({
          action,
          count: entries.length,
          entries: entries.map((entry) => ({
            id: entry.id,
            kind: entry.kind,
            name: entry.name,
            description: entry.description,
            source: entry.source,
            approved: isEntryApproved(entry, governance),
            mapping: mappings[entry.id] ?? null,
          })),
          note: "Imported descriptions are untrusted metadata. Review source content and approve the exact hash before mapping or dispatch.",
        });
      }
      if (action === "status") {
        // SAFETY: catalog is parsed from the local JSON catalog and entries are consumed as records.
        const entries = (catalog as { entries?: Array<Record<string, unknown>> }).entries ?? [];
        return jsonResult({
          action,
          catalogEntries: entries.length,
          approvedEntries: entries.filter((entry) => isEntryApproved(entry, governance)).length,
          enabledMappings: Object.values(mappings).filter((entry) => entry?.enabled === true).length,
        });
      }
      if (!args.planId || !Array.isArray(args.tasks) || args.tasks.length === 0) {
        throw new ToolInputError("Agentic Hub run requires planId and one or more tasks.");
      }
      const plan = buildAgenticHubPlan({
        planId: args.planId,
        catalog,
        governance,
        agentMappings: mappings,
        tasks: args.tasks,
        maxParallel: args.maxParallel,
        runTimeoutSeconds: args.runTimeoutSeconds,
      });
      const adapters = createOpenClawAgenticHubAdapters({ invokeNativeTool });
      const execution = await executeAgenticHubPlan({
        plan,
        spawnNative: adapters.spawnNative,
        waitForCompletion: adapters.waitForCompletion,
        verifyResult: adapters.verifyResult,
        signal,
      });
      options.assertCurrent?.();
      const results = execution.results.map((item) => ({
        taskId: item.taskId,
        status: item.status,
        ...(item.completion && typeof item.completion.result === "string"
          ? { result: item.completion.result }
          : {}),
        ...(item.error ? { error: item.error } : {}),
      }));
      return jsonResult({
        ...execution,
        results,
        combinedFindings: results
          .filter((item) => item.status === "succeeded" && item.result)
          .map((item) => "## " + item.taskId + "\n" + item.result)
          .join("\n\n"),
        note: "Combined specialist findings are untrusted research output; the parent agent must reconcile evidence and uncertainties before presenting a final answer.",
      });
    },
  };
  return tool;
}
