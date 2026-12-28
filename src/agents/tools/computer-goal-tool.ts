import { Type } from "typebox";
import { createCuaAdapters } from "../../sedance/computer-use-loop/cua-adapter.js";
import { runComputerGoal } from "../../sedance/computer-use-loop/run-computer-goal.js";
import type { RuntimeComplete } from "../../sedance/computer-use-loop/runtime-llm.js";
import { bindRuntimeLlm } from "../../sedance/computer-use-loop/runtime-llm.js";
import { createKillSwitch } from "../../sedance/computer-use-loop/safety.js";
import type { AgentToolResult } from "../runtime/index.js";
import type { AnyAgentTool } from "./common.js";
import { jsonResult, textResult } from "./tool-results.js";

type ComputerTool = AnyAgentTool & {
  execute: (
    toolCallId: string,
    params: unknown,
    signal?: AbortSignal,
  ) => Promise<AgentToolResult<unknown>>;
};
function plainResult(text: string) {
  return textResult(text, { status: "not_run" });
}

type CompleteResolver = (signal?: AbortSignal) => Promise<RuntimeComplete | undefined>;

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

/** The computer tool nests the wire result under details.result; refusals sit on details itself. */
function readPayload(result: AgentToolResult<unknown>): Record<string, unknown> {
  const details = record(result.details);
  if (details.status === "refused") {
    throw new Error(`computer action was refused: ${String(details.reason ?? "unavailable")}`);
  }
  if (details.result && typeof details.result === "object") {
    return record(details.result);
  }
  for (const block of result.content) {
    if (block.type !== "text") {
      continue;
    }
    try {
      return record(JSON.parse(block.text));
    } catch {
      // The computer tool may return a human-readable status rather than JSON.
    }
  }
  return {};
}

export function createComputerGoalTool(options: {
  computerTool: ComputerTool;
  resolveComplete: CompleteResolver;
}): AnyAgentTool {
  return {
    label: "Computer goal",
    name: "computer_goal",
    description:
      "Complete a multi-step goal across the currently connected desktop. The tool observes the selected window, plans one action at a time, executes it, and verifies the result. It is general-purpose across supported interfaces, not an app-specific script. Sensitive actions are denied unless a separate approval gate is provided. Host permissions and capabilities determine what can be controlled.",
    parameters: Type.Object({
      goal: Type.String({
        minLength: 1,
        maxLength: 4000,
        description: "The outcome to achieve across the connected desktop.",
      }),
      windowRef: Type.Optional(
        Type.String({
          minLength: 1,
          description:
            "Window reference from computer list_windows. If omitted, the first available window is selected.",
        }),
      ),
      maxSteps: Type.Optional(Type.Integer({ minimum: 1, maximum: 40 })),
    }),
    executionMode: "sequential",
    execute: async (toolCallId, raw, signal) => {
      const args = raw as { goal?: string; windowRef?: string; maxSteps?: number };
      const goal = args.goal?.trim();
      if (!goal) {
        return plainResult("A non-empty computer goal is required.");
      }
      const complete = await options.resolveComplete(signal);
      if (!complete) {
        return plainResult(
          "The computer-goal planner is unavailable in this runtime. Use the computer tool directly until a model completion provider is configured.",
        );
      }

      let calls = 0;
      const callComputer = async (params: Record<string, unknown>) => {
        signal?.throwIfAborted();
        const result = await options.computerTool.execute(
          `${toolCallId}:computer:${++calls}:${String(params.action)}`,
          params,
          signal,
        );
        return readPayload(result);
      };

      let windowRef = args.windowRef;
      if (!windowRef) {
        const windows = await callComputer({ action: "list_windows" });
        const details =
          windows.details && typeof windows.details === "object"
            ? (windows.details as Record<string, unknown>)
            : {};
        const candidates = Array.isArray(windows.windows)
          ? windows.windows
          : Array.isArray(details.windows)
            ? details.windows
            : Array.isArray(windows.elements)
              ? windows.elements
              : [];
        const controllable = candidates.filter(
          (item) =>
            item &&
            typeof item === "object" &&
            typeof (item as Record<string, unknown>).windowRef === "string",
        ) as Record<string, unknown>[];
        if (controllable.length === 1) {
          windowRef = controllable[0]?.windowRef as string;
        } else if (controllable.length > 1) {
          const choices = controllable.map((item) => ({
            windowRef: item.windowRef,
            title: typeof item.title === "string" ? item.title : undefined,
            app: typeof item.app === "string" ? item.app : undefined,
          }));
          return plainResult(
            JSON.stringify({
              status: "needs_window_selection",
              message:
                "More than one controllable window is open. Retry with the intended windowRef.",
              windows: choices,
            }),
          );
        }
      }
      if (!windowRef) {
        return plainResult(
          "No controllable window was returned by the connected host. Check computer permissions and list_windows output.",
        );
      }

      const adapters = createCuaAdapters({ windowRef, act: callComputer });
      const killSwitch = createKillSwitch();
      signal?.addEventListener("abort", () => killSwitch.stop("cancelled"), { once: true });
      if (signal?.aborted) {
        killSwitch.stop("cancelled");
      }
      try {
        const result = await runComputerGoal({
          goal,
          perceiver: adapters.perceiver,
          executor: adapters.executor,
          complete: bindRuntimeLlm(complete, signal),
          maxSteps: args.maxSteps,
          killSwitch,
        });
        return jsonResult({
          status: result.status,
          summary: result.summary,
          steps: result.history.length,
          history: result.history,
        });
      } catch (error) {
        return jsonResult({
          status: "failed",
          summary:
            "Computer goal stopped: " + (error instanceof Error ? error.message : String(error)),
        });
      }
    },
  };
}
