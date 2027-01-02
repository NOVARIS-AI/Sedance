import { randomUUID } from "node:crypto";
import { Type } from "typebox";
import type { AgentToolResult } from "../runtime/index.js";
import type { AnyAgentTool } from "./common.js";
import { jsonResult } from "./common.js";
import { textResult } from "./tool-results.js";
import type { RuntimeComplete } from "../../sedance/computer-use-loop/runtime-llm.js";
import { runSedanceDeviceGoal } from "../../sedance/computer-use-loop/device-session.js";
import type { AndroidInvoke, ComputerAction, Observation } from "../../sedance/computer-use-loop/index.js";
import { bindRuntimeLlm } from "../../sedance/computer-use-loop/runtime-llm.js";

type ExecutableTool = AnyAgentTool & {
  execute: (toolCallId: string, params: unknown, signal?: AbortSignal) => Promise<AgentToolResult<unknown>>;
};
type MobileUiTool = ExecutableTool & {
  executeWithHumanApproval?: (
    toolCallId: string,
    params: unknown,
    signal?: AbortSignal,
  ) => Promise<unknown>;
};
type CompleteResolver = (signal?: AbortSignal) => Promise<RuntimeComplete | undefined>;

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : {};
}

function resultDetails(result: unknown): Record<string, unknown> {
  const envelope = record(result);
  const details = record(envelope.details);
  if (Object.keys(details).length) return details;
  const content = Array.isArray(envelope.content) ? envelope.content : [];
  for (const rawBlock of content) {
    const block = record(rawBlock);
    if (block.type !== "text" || typeof block.text !== "string") continue;
    try {
      const parsed = record(JSON.parse(block.text));
      if (Object.keys(parsed).length) return parsed;
    } catch {
      // Human-readable tool output is not a structured mobile UI result.
    }
  }
  return {};
}

function approvalGranted(result: AgentToolResult<unknown>): boolean {
  const details = resultDetails(result);
  const answers = record(details.answers);
  const answerMap = record(answers.answers);
  return details.status === "answered" &&
    Array.isArray(answerMap.sedance_android_action) &&
    answerMap.sedance_android_action[0] === "Approve this Android action";
}

function actionLabel(action: ComputerAction, observation: Observation): string {
  if (action.kind === "click" || action.kind === "type" || action.kind === "scroll") {
    const element = observation.elements.find((item) => item.ref === action.ref);
    return element?.label ?? element?.role ?? action.ref ?? "selected element";
  }
  return action.kind === "key" ? action.keys : action.kind;
}

export function createSedanceAndroidGoalTool(options: {
  mobileUiTool: MobileUiTool;
  askUserTool?: ExecutableTool | null;
  resolveComplete: CompleteResolver;
}): AnyAgentTool {
  let callSequence = 0;
  const nextId = (prefix: string) => "sedance-android-" + prefix + "-" + (++callSequence) + "-" + randomUUID();

  return {
    label: "Sedance Android goal",
    name: "sedance_android_goal",
    description:
      "Use Sedance's shared observe-plan-act-verify engine on one paired Android phone. Android deliberately performs at most one action per tool call. Every state-changing action requires a separate user approval; sensitive fields and unsupported actions remain blocked. The phone must be paired and Android Accessibility Control enabled. This is not unrestricted background control.",
    parameters: Type.Object({
      goal: Type.String({ minLength: 1, maxLength: 4000 }),
      node: Type.Optional(Type.String({ minLength: 1 })),
    }),
    executionMode: "sequential",
    execute: async (toolCallId, raw, signal) => {
      const args = record(raw);
      const goal = typeof args.goal === "string" ? args.goal.trim() : undefined;
      const node = typeof args.node === "string" ? args.node : undefined;
      if (!goal) return textResult("A non-empty Android goal is required.", { status: "failed" });

      const complete = await options.resolveComplete(signal);
      if (!complete) {
        return textResult(
          "The Sedance Android planner is unavailable in this runtime. Configure the runtime model completion provider and retry.",
          { status: "unavailable", reason: "planner_unavailable" },
        );
      }

      let snapshotId: string | undefined;
      const invoke: AndroidInvoke = async (operation, payload, invokeSignal) => {
        invokeSignal?.throwIfAborted();
        if (operation === "snapshot") {
          const result = await options.mobileUiTool.execute(
            nextId("observe"),
            { action: "observe", ...(node ? { node } : {}) },
            invokeSignal,
          );
          const details = resultDetails(result);
          const id = typeof details.snapshotId === "string" ? details.snapshotId : undefined;
          if (!id || !Array.isArray(details.nodes)) {
            throw new Error("Android did not return a valid semantic accessibility snapshot.");
          }
          snapshotId = id;
          return {
            id,
            nodes: details.nodes.flatMap((rawNode) => {
              const node = record(rawNode);
              if (typeof node.ref !== "string" || node.ref.length === 0) return [];
              const flags = record(node.flags);
              return [{
                ref: node.ref,
                role: node.role,
                text: node.text,
                contentDescription: node.contentDescription,
                enabled: flags.enabled === true,
              }];
            }),
          };
        }

        if (!snapshotId) throw new Error("A fresh Android snapshot is required before acting.");
        const mobileAction =
          operation === "activate" ? { type: "activate", ref: payload.ref } :
          operation === "setText" ? { type: "set_text", ref: payload.ref, text: payload.text } :
          operation === "scroll" ? (payload.direction === "up" ? { type: "scroll", ref: payload.ref, direction: "backward" } : payload.direction === "down" ? { type: "scroll", ref: payload.ref, direction: "forward" } : undefined) :
          operation === "globalAction" ? { type: "global_action", name: payload.action } :
          operation === "wait" ? { type: "wait", ms: payload.ms } :
          undefined;
        if (!mobileAction) {
          return { ok: false, code: "ACTION_NOT_SUPPORTED", error: "Unsupported Android action." };
        }
        if (!options.mobileUiTool.executeWithHumanApproval) {
          return { ok: false, code: "APPROVAL_PATH_UNAVAILABLE", error: "The private Android approval path is unavailable." };
        }
        const result = await options.mobileUiTool.executeWithHumanApproval(
          nextId("act"),
          {
            action: "act",
            ...(node ? { node } : {}),
            snapshotId,
            mobileAction,
          },
          invokeSignal,
        );
        const details = resultDetails(result);
        const outcome = record(details.outcome);
        const code = typeof outcome.code === "string" ? outcome.code : "UNKNOWN";
        const nextSnapshot = record(details.snapshot);
        if (typeof nextSnapshot.snapshotId === "string") snapshotId = nextSnapshot.snapshotId;
        return {
          ok: code === "completed" || code === "accepted_but_unverified",
          code,
          error: typeof outcome.message === "string" ? outcome.message : undefined,
        };
      };

      const approve = async (action: ComputerAction, observation: Observation) => {
        if (!options.askUserTool) return false;
        const result = await options.askUserTool.execute(
          nextId("approval"),
          {
            timeoutSeconds: 300,
            questions: [{
              id: "sedance_android_action",
              header: "Sedance Android action",
              question:
                "Review this single phone action before it runs.\n\n" +
                "Target: " + actionLabel(action, observation) + "\n" +
                "Action: " + JSON.stringify(action) + "\n\n" +
                "Approve only if this is exactly what you intended.",
              options: [
                { label: "Approve this Android action" },
                { label: "Cancel this action" },
              ],
            }],
          },
          signal,
        );
        return approvalGranted(result);
      };

      try {
        const result = await runSedanceDeviceGoal({
          target: { kind: "android", invoke },
          goal,
          complete: bindRuntimeLlm(complete, signal),
          approve,
          maxSteps: 1,
          signal,
        });
        return jsonResult({
          status: result.status,
          summary: result.summary,
          steps: result.history.length,
          history: result.history,
          platform: "android",
          execution: "sedance-supervised",
          nextStepRequiresNewUserTurn: result.status === "step_limit",
        });
      } catch (error) {
        return textResult(
          "Sedance Android task stopped: " + (error instanceof Error ? error.message : String(error)),
          { status: "failed", reason: error instanceof Error ? error.message : String(error) },
        );
      }
    },
  };
}
