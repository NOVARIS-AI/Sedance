import { Type } from "typebox";
import type { AnyAgentTool } from "./common.js";
import { jsonResult, textResult } from "./common.js";

type ExecutableTool = AnyAgentTool & {
  execute: (toolCallId: string, params: unknown, signal?: AbortSignal) => Promise<{
    details?: unknown;
    content?: Array<{ type: string; text?: string }>;
  }>;
  executeWithHumanApproval?: (toolCallId: string, params: unknown, signal?: AbortSignal) => Promise<{
    details?: unknown;
    content?: Array<{ type: string; text?: string }>;
  }>;
};

const ActionSchema = Type.Union([
  Type.Object({ type: Type.Literal("activate"), ref: Type.String({ minLength: 1 }) }),
  Type.Object({
    type: Type.Literal("set_text"),
    ref: Type.String({ minLength: 1 }),
    text: Type.String({ maxLength: 4000 }),
  }),
  Type.Object({
    type: Type.Literal("scroll"),
    ref: Type.String({ minLength: 1 }),
    direction: Type.Union([Type.Literal("forward"), Type.Literal("backward")]),
  }),
  Type.Object({
    type: Type.Literal("global_action"),
    name: Type.Union([
      Type.Literal("back"),
      Type.Literal("home"),
      Type.Literal("recents"),
      Type.Literal("notifications"),
    ]),
  }),
  Type.Object({ type: Type.Literal("wait"), ms: Type.Integer({ minimum: 0, maximum: 5000 }) }),
]);

const INPUT = Type.Object({
  node: Type.Optional(Type.String({ minLength: 1 })),
  action: ActionSchema,
});

type Action = {
  type: "activate" | "set_text" | "scroll" | "global_action" | "wait";
  ref?: string;
  text?: string;
  direction?: "forward" | "backward";
  name?: "back" | "home" | "recents" | "notifications";
  ms?: number;
};

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function detailsOf(result: Awaited<ReturnType<ExecutableTool["execute"]>>): Record<string, unknown> {
  const details = record(result.details);
  if (details) { return details; }
  for (const block of result.content ?? []) {
    if (block.type !== "text" || typeof block.text !== "string") { continue; }
    try {
      const parsed = record(JSON.parse(block.text));
      if (parsed) { return parsed; }
    } catch {
      // A human-readable tool result is not a structured snapshot.
    }
  }
  return {};
}

function targetLabel(node: Record<string, unknown>): string {
  for (const key of ["text", "contentDescription", "role", "viewId", "ref"]) {
    const value = node[key];
    if (typeof value === "string" && value.trim()) { return value.trim(); }
  }
  return "unnamed control";
}

function actionDescription(action: Action, target?: string): string {
  switch (action.type) {
    case "activate": return `Activate “${target ?? action.ref}”.`;
    case "set_text": return `Enter this text in “${target ?? action.ref}”: ${JSON.stringify(action.text ?? "")}`;
    case "scroll": return `Scroll ${action.direction} inside “${target ?? action.ref}”.`;
    case "global_action": return `Use Android navigation action: ${action.name}.`;
    case "wait": return `Wait ${action.ms ?? 0} milliseconds.`;
  }
}

const SENSITIVE_FIELD = /\b(password|passcode|pin|one[_ -]?time|otp|verification|security[_ -]?code|recovery[_ -]?code|cvv|cvc|card[_ -]?number|credit[_ -]?card|debit[_ -]?card|bank[_ -]?account|account[_ -]?number|routing[_ -]?number|iban|social[_ -]?security|ssn)\b/i;

export function createAndroidUiStepTool(options: {
  mobileUiTool: ExecutableTool;
  askUserTool: ExecutableTool;
}): AnyAgentTool {
  let actionAttempted = false;
  return {
    label: "Android supervised step",
    name: "android_ui_step",
    description:
      "Perform exactly one user-directed Android UI action. The tool takes a fresh semantic snapshot, checks the target, shows the exact action to the user through ask_user, and executes only after the user explicitly approves. Never chain this tool into an autonomous multi-step Android agent loop. For broader goals, explain the steps and ask the user to direct each individual action.",
    parameters: INPUT,
    executionMode: "sequential",
    execute: async (toolCallId, raw, signal) => {
      if (actionAttempted) {
        return jsonResult({
          status: "blocked",
          reason: "one_android_action_per_user_turn",
          message: "Only one Android action is allowed in this turn. Ask the user for the next instruction before continuing.",
        });
      }
      actionAttempted = true;
      signal?.throwIfAborted();
      const args = raw as { node?: string; action: Action };
      if (!args?.action || typeof args.action !== "object") {
        return textResult("A single Android action is required.", { status: "failed", reason: "missing_action" });
      }

      const observed = await options.mobileUiTool.execute(
        `${toolCallId}:observe`,
        { action: "observe", ...(args.node ? { node: args.node } : {}) },
        signal,
      );
      const snapshot = detailsOf(observed);
      const snapshotId = typeof snapshot.snapshotId === "string" ? snapshot.snapshotId : undefined;
      const nodes = Array.isArray(snapshot.nodes) ? snapshot.nodes.map(record).filter(Boolean) as Record<string, unknown>[] : [];
      if (!snapshotId) { return textResult("Android did not return a valid fresh snapshot. No action was taken.", { status: "blocked", reason: "invalid_snapshot" }); }

      const action = args.action;
      let target: Record<string, unknown> | undefined;
      if ("ref" in action && typeof action.ref === "string") {
        target = nodes.find((node) => node.ref === action.ref);
        if (!target) { return jsonResult({ status: "blocked", reason: "target_not_in_fresh_snapshot", snapshotId }); }
        const flags = record(target.flags) ?? {};
        if (flags.enabled !== true) { return jsonResult({ status: "blocked", reason: "target_disabled", target: targetLabel(target) }); }
        if (action.type === "activate" && flags.clickable !== true) {
          return jsonResult({ status: "blocked", reason: "target_not_clickable", target: targetLabel(target) });
        }
        if (action.type === "set_text" && flags.editable !== true) {
          return jsonResult({ status: "blocked", reason: "target_not_editable", target: targetLabel(target) });
        }
        if (action.type === "scroll" && flags.scrollable !== true) {
          return jsonResult({ status: "blocked", reason: "target_not_scrollable", target: targetLabel(target) });
        }
        const context = [target.text, target.contentDescription, target.viewId, target.role]
          .filter((value): value is string => typeof value === "string")
          .join(" ");
        if (action.type === "set_text" && target.sensitive === true) {
          return textResult("Refused: this Android field is sensitive or lacks a verifiable field label. No text was entered.", { status: "blocked", reason: "sensitive_field" });
        }
        if (action.type === "set_text" && SENSITIVE_FIELD.test(context)) {
          return jsonResult({
            status: "blocked",
            reason: "sensitive_input_requires_a_supported_secure_flow",
            target: targetLabel(target),
          });
        }
      }

      const targetName = target ? targetLabel(target) : undefined;
      const packageName = typeof snapshot.package === "string" ? snapshot.package : "unknown app";
      const windowTitle = typeof snapshot.windowTitle === "string" ? snapshot.windowTitle : "unknown screen";
      const approval = await options.askUserTool.execute(
        `${toolCallId}:approval`,
        {
          timeoutSeconds: 300,
          questions: [{
            id: "android_action",
            header: "Android step",
            question:
              `Review this one action before it runs.\n\nApp: ${packageName}\nScreen: ${windowTitle}\nTarget: ${targetName ?? "Android navigation"}\nAction: ${actionDescription(action, targetName)}\n\nApprove only if this is exactly what you intended.`,
            options: [
              { label: "Approve this step" },
              { label: "Cancel this step" },
            ],
          }],
        },
        signal,
      );
      const answer = detailsOf(approval);
      const answers = record(answer.answers);
      const answerMap = record(answers?.answers);
      const selected = Array.isArray(answerMap?.android_action) ? answerMap.android_action[0] : undefined;
      if (answer.status !== "answered" || selected !== "Approve this step") {
        return jsonResult({ status: "cancelled", message: "No Android action was executed." });
      }

      signal?.throwIfAborted();
      const mobileAction =
        action.type === "activate" ? { type: "activate", ref: action.ref } :
        action.type === "set_text" ? { type: "set_text", ref: action.ref, text: action.text ?? "" } :
        action.type === "scroll" ? { type: "scroll", ref: action.ref, direction: action.direction } :
        action.type === "global_action" ? { type: "global_action", name: action.name } :
        { type: "wait", ms: action.ms ?? 0 };

      if (!options.mobileUiTool.executeWithHumanApproval) {
        return textResult("Android human-approval execution is not enabled. No action was taken.", { status: "blocked", reason: "approval_execution_unavailable" });
      }
      const executed = await options.mobileUiTool.executeWithHumanApproval(
        `${toolCallId}:act`,
        {
          action: "act",
          ...(args.node ? { node: args.node } : {}),
          snapshotId,
          mobileAction,
          },
        signal,
      );
      const outcome = detailsOf(executed);
      if (outcome.code === "confirmation_required") {
        return jsonResult({ status: "blocked", reason: "mobile_tool_confirmation_not_satisfied", outcome });
      }
      return jsonResult({
        status: "executed",
        action: action.type,
        target: targetName,
        outcome,
      });
    },
  };
}
