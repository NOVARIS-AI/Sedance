import { randomUUID } from "node:crypto";
import { Type } from "typebox";
import type { AnyAgentTool } from "./common.js";
import type { AgentToolResult } from "../runtime/index.js";
import type { RuntimeComplete } from "../../sedance/computer-use-loop/runtime-llm.js";
import { bindRuntimeLlm } from "../../sedance/computer-use-loop/runtime-llm.js";
import { runComputerGoal } from "../../sedance/computer-use-loop/run-computer-goal.js";
import { createCuaAdapters } from "../../sedance/computer-use-loop/cua-adapter.js";
import { textResult } from "./tool-results.js";

type ComputerTool = AnyAgentTool & {
  execute: (toolCallId: string, params: unknown, signal?: AbortSignal) => Promise<AgentToolResult<unknown>>;
};
type CompleteResolver = (signal?: AbortSignal) => Promise<RuntimeComplete | undefined>;
type AskUserTool = ComputerTool;

const SENSITIVE_FIELD = /\b(password|passcode|pin|one[_ -]?time|otp|verification|security[_ -]?code|recovery[_ -]?code|cvv|cvc|card[_ -]?number|credit[_ -]?card|debit[_ -]?card|bank[_ -]?account|account[_ -]?number|routing[_ -]?number|iban|social[_ -]?security|ssn)\b/i;
const GENERIC_FIELD_LABEL = /^(edit|edittext|text|textbox|input|field|editable|element|control|unknown|value|redacted|enter|type|here)$/i;
function hasMeaningfulFieldLabel(label: string): boolean {
  const tokens = label.toLowerCase().split(/[^a-z0-9]+/).filter((token) =>
    token.length > 1 && [...token].some((character: string) => /[a-z]/.test(character)) && !GENERIC_FIELD_LABEL.test(token),
  );
  return tokens.length > 0;
}

function approvalSelected(result: AgentToolResult<unknown>): boolean {
  const details = result.details && typeof result.details === "object" ? result.details as Record<string, unknown> : {};
  let value: Record<string, unknown> = details;
  if (Object.keys(value).length === 0) {
    for (const block of result.content) {
      if (block.type !== "text") { continue; }
      try { const parsed: unknown = JSON.parse(block.text); if (parsed && typeof parsed === "object") { value = parsed as Record<string, unknown>; } } catch { /* not structured */ }
    }
  }
  const answers = value.answers && typeof value.answers === "object" ? value.answers as Record<string, unknown> : {};
  const answerMap = answers.answers && typeof answers.answers === "object" ? answers.answers as Record<string, unknown> : {};
  return value.status === "answered" && Array.isArray(answerMap.desktop_action) && answerMap.desktop_action[0] === "Approve this desktop action";
}

function readTextResult(result: AgentToolResult<unknown>): Record<string, unknown> {
  // computer-tool projects the raw ComputerActResult into details.result and may
  // also emit image blocks. Prefer that structured payload over reparsing text.
  const details = result.details && typeof result.details === "object"
    ? result.details as Record<string, unknown>
    : {};
  const structured = details.result;
  if (structured && typeof structured === "object") {
    return structured as Record<string, unknown>;
  }
  for (const block of result.content) {
    if (block.type !== "text") { continue; }
    try {
      const parsed: unknown = JSON.parse(block.text);
      if (parsed && typeof parsed === "object") { return parsed as Record<string, unknown>; }
    } catch {
      // The computer tool may return a human-readable status rather than JSON.
    }
  }
  return {};
}

function normalizeObservation(value: Record<string, unknown>): Record<string, unknown> {
  const details = value.details && typeof value.details === "object" ? value.details as Record<string, unknown> : {};
  const result = details.result && typeof details.result === "object" ? details.result as Record<string, unknown> : value;
  const observation = result.observation && typeof result.observation === "object" ? result.observation as Record<string, unknown> : result;
  return {
    ...result,
    ...observation,
    observationId: observation.observationId ?? result.observationId,
    elements: observation.elements ?? result.elements ?? [],
  };
}

export function createComputerGoalTool(options: {
  computerTool: ComputerTool;
  resolveComplete: CompleteResolver;
  askUserTool?: AskUserTool | null;
}): AnyAgentTool {
  return {
    label: "Computer goal",
    name: "computer_goal",
    description: "Complete a multi-step goal across the currently connected desktop. The tool observes the selected window, plans one action at a time, executes it, and verifies the result. It is general-purpose across supported interfaces, not an app-specific script. Sensitive desktop clicks and destructive shortcuts require a separate interactive approval prompt; if that prompt is unavailable or declined, the action is blocked. Generic typing into detected sensitive fields is blocked. Host permissions and capabilities determine what can be controlled.",
    parameters: Type.Object({
      goal: Type.String({ minLength: 1, maxLength: 4000, description: "The outcome to achieve across the connected desktop." }),
      windowRef: Type.Optional(Type.String({ minLength: 1, description: "Window reference from computer list_windows. If omitted, automatic selection is allowed only when exactly one controllable window exists; otherwise the tool returns needs_window_selection." })),
      maxSteps: Type.Optional(Type.Integer({ minimum: 1, maximum: 40 })),
    }),
    executionMode: "sequential",
    execute: async (toolCallId, raw, signal) => {
      const args = raw as { goal?: string; windowRef?: string; maxSteps?: number };
      const goal = args.goal?.trim();
      if (!goal) { return textResult("A non-empty computer goal is required.", { status: "failed", reason: "missing_goal" }); }
      const complete = await options.resolveComplete(signal);
      if (!complete) { return textResult("The computer-goal planner is unavailable in this runtime. Use the computer tool directly until a model completion provider is configured.", { status: "unavailable", reason: "planner_unavailable" }); }

      const callComputer = async (params: Record<string, unknown>) => {
        signal?.throwIfAborted();
        const result = await options.computerTool.execute(`${toolCallId}:computer:${String(params.action)}`, params, signal);
        const normalized = normalizeObservation(readTextResult(result));
        if (normalized.ok === false) {
          const details = normalized.details && typeof normalized.details === "object" ? JSON.stringify(normalized.details) : "computer action was refused";
          throw new Error(details);
        }
        return normalized;
      };

      let windowRef = args.windowRef;
      if (!windowRef) {
        const windows = await callComputer({ action: "list_windows" });
        const details = windows.details && typeof windows.details === "object" ? windows.details as Record<string, unknown> : {};
        const candidates = Array.isArray(windows.windows) ? windows.windows : Array.isArray(details.windows) ? details.windows : Array.isArray(windows.elements) ? windows.elements : [];
        const controllable = candidates.filter((item) => item && typeof item === "object" && typeof (item as Record<string, unknown>).windowRef === "string") as Record<string, unknown>[];
        if (controllable.length === 1) {
          windowRef = controllable[0]?.windowRef as string | undefined;
        } else if (controllable.length > 1) {
          const choices = controllable.map((item) => ({
            windowRef: item.windowRef,
            title: typeof item.title === "string" ? item.title : undefined,
            app: typeof item.app === "string" ? item.app : undefined,
          }));
          return textResult(JSON.stringify({
            status: "needs_window_selection",
            message: "More than one controllable window is open. Retry with the intended windowRef.",
            windows: choices,
          }), { status: "needs_window_selection", windows: choices });
        }
      }
      if (!windowRef) { return textResult("No controllable window was returned by the connected host. Check computer permissions and list_windows output.", { status: "unavailable", reason: "no_controllable_window" }); }

      let currentObservationId: string | undefined;
      let currentObservation: Record<string, unknown> | undefined;
      const adapters = createCuaAdapters({
        windowRef,
        act: async (params) => {
          if (params.action === "get_window_state") {
            const observation = await callComputer(params);
            currentObservation = observation;
            currentObservationId = typeof observation.observationId === "string" ? observation.observationId : undefined;
            return observation;
          }
          const elementRef = typeof params.elementRef === "string" ? params.elementRef : undefined;
          const observedElements = Array.isArray(currentObservation?.elements)
            ? currentObservation.elements as Record<string, unknown>[]
            : [];
          const target = elementRef
            ? observedElements.find((element) => (element.elementRef ?? element.ref) === elementRef)
            : undefined;
          const viewId = typeof target?.viewId === "string" ? target.viewId.split(/[/:]/).pop() : undefined;
          const fieldLabel = [target?.label, target?.contentDescription, viewId]
            .filter((value): value is string => typeof value === "string")
            .join(" ");
          if (params.action === "type" && (!elementRef || !target || !hasMeaningfulFieldLabel(fieldLabel) || SENSITIVE_FIELD.test(fieldLabel))) {
            throw new Error("Typing requires a verified, meaningfully labeled, non-sensitive desktop field. Password, verification, payment, generic and unknown-focus fields are blocked.");
          }
          const action = params.action;
          if (action === "click") { return await callComputer({ action: "left_click", windowRef, elementRef: params.elementRef, ...(currentObservationId ? { observationId: currentObservationId } : {}) }); }
          if (action === "type") { return await callComputer({ action: "type", windowRef, text: params.text, ...(params.elementRef ? { elementRef: params.elementRef } : {}), ...(currentObservationId ? { observationId: currentObservationId } : {}) }); }
          if (action === "key") { return await callComputer({ action: "key", windowRef, keys: params.keys }); }
          if (action === "scroll") { return await callComputer({ action: "scroll", windowRef, scrollDirection: params.scrollDirection, scrollAmount: params.scrollAmount, ...(params.elementRef ? { elementRef: params.elementRef } : {}), ...(currentObservationId ? { observationId: currentObservationId } : {}) }); }
          throw new Error("Unsupported computer action: " + String(action));
        },
      });
      try {
        const result = await runComputerGoal({
          goal,
          perceiver: adapters.perceiver,
          executor: adapters.executor,
          complete: bindRuntimeLlm(complete, signal),
          approve: async (action, observation) => {
            if (!options.askUserTool) { return false; }
            const target = action.kind === "click"
              ? observation.elements.find((element) => element.ref === action.ref)
              : undefined;
            const targetLabel = target?.label ?? "keyboard or desktop action";
            const approval = await options.askUserTool.execute(
              `${toolCallId}:approval:${randomUUID()}`,
              {
                timeoutSeconds: 300,
                questions: [{
                  id: "desktop_action",
                  header: "Desktop action",
                  question: `Review this action before it runs.\n\nWindow: ${windowRef}\nTarget: ${targetLabel}\nAction: ${JSON.stringify(action)}\n\nApprove only if this is exactly what you intended.`,
                  options: [
                    { label: "Approve this desktop action" },
                    { label: "Cancel this action" },
                  ],
                }],
              },
              signal,
            );
            return approvalSelected(approval);
          },
          maxSteps: args.maxSteps,
          signal,
        });
        return textResult(JSON.stringify({ status: result.status, summary: result.summary, steps: result.history.length, history: result.history }), { status: result.status, summary: result.summary, steps: result.history.length, history: result.history });
      } catch (error) {
        return textResult("Computer goal stopped: " + (error instanceof Error ? error.message : String(error)), { status: "failed", reason: error instanceof Error ? error.message : String(error) });
      }
    },
  };
}
