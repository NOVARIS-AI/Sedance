import type { ComputerAction, Expectation, Observation, PlanStep, Planner } from "./types.js";

export type LlmComplete = (input: { system: string; user: string }) => Promise<string>;

const SYSTEM_PROMPT = `You operate a computer or phone through its accessibility tree. Reply with ONE JSON object and nothing else:
{"action": <action>, "expect": {"appears": {"role"?, "label"?}, "disappears": {"role"?, "label"?}, "changed"?: boolean}}
Actions: {"kind":"click","ref"} {"kind":"type","text","ref"?} {"kind":"key","keys"} {"kind":"scroll","direction":"up|down|left|right","amount"?,"ref"?} {"kind":"drag","fromRef","toRef"} {"kind":"navigate","target"} {"kind":"wait","ms"} {"kind":"done","summary"} {"kind":"fail","reason"}.
Use only refs from the current element list. Use "done" only when the goal is visibly complete. Use "fail" if the goal cannot be done. "expect" is optional.`;

const str = (value: unknown): value is string => typeof value === "string" && value.length > 0;
const DIRECTIONS = new Set(["up", "down", "left", "right"]);

export function parsePlanStep(raw: string): PlanStep | string {
  const match = /\{[\s\S]*\}/.exec(raw);
  if (!match) {
    return "no JSON object found";
  }
  let value: unknown;
  try {
    value = JSON.parse(match[0]);
  } catch {
    return "invalid JSON";
  }
  const record = value as { action?: Record<string, unknown>; expect?: Expectation };
  const a = record?.action;
  if (!a || typeof a !== "object") {
    return 'missing "action"';
  }
  let action: ComputerAction | undefined;
  switch (a.kind) {
    case "click":
      action = str(a.ref) ? { kind: "click", ref: a.ref } : undefined;
      break;
    case "type":
      action = str(a.text)
        ? { kind: "type", text: a.text, ...(str(a.ref) ? { ref: a.ref } : {}) }
        : undefined;
      break;
    case "key":
      action = str(a.keys) ? { kind: "key", keys: a.keys } : undefined;
      break;
    case "scroll":
      action =
        typeof a.direction === "string" && DIRECTIONS.has(a.direction)
          ? {
              kind: "scroll",
              direction: a.direction as "up" | "down" | "left" | "right",
              ...(typeof a.amount === "number" ? { amount: a.amount } : {}),
              ...(str(a.ref) ? { ref: a.ref } : {}),
            }
          : undefined;
      break;
    case "drag":
      action =
        str(a.fromRef) && str(a.toRef)
          ? { kind: "drag", fromRef: a.fromRef, toRef: a.toRef }
          : undefined;
      break;
    case "navigate":
      action = str(a.target) ? { kind: "navigate", target: a.target } : undefined;
      break;
    case "wait":
      action =
        typeof a.ms === "number"
          ? { kind: "wait", ms: Math.min(Math.max(a.ms, 0), 10_000) }
          : undefined;
      break;
    case "done":
      action = str(a.summary) ? { kind: "done", summary: a.summary } : undefined;
      break;
    case "fail":
      action = str(a.reason) ? { kind: "fail", reason: a.reason } : undefined;
      break;
  }
  if (!action) {
    return `invalid action "${String(a.kind)}"`;
  }
  return {
    action,
    ...(record.expect && typeof record.expect === "object" ? { expect: record.expect } : {}),
  };
}

function renderElements(observation: Observation, max: number): string {
  return observation.elements
    .slice(0, max)
    .map(
      (e) =>
        `${e.ref} | ${e.role} | ${e.label ?? ""}${e.value ? ` = ${e.value}` : ""}${e.enabled === false ? " (disabled)" : ""}`,
    )
    .join("\n");
}

export function createLlmPlanner(options: {
  complete: LlmComplete;
  maxElements?: number;
  maxHistory?: number;
}): Planner {
  const maxElements = options.maxElements ?? 300;
  const maxHistory = options.maxHistory ?? 12;
  return {
    async plan({ goal, observation, history, hint }) {
      const recent = history
        .slice(-maxHistory)
        .map(
          (h) =>
            `${h.step}. ${JSON.stringify(h.action)} -> ${h.outcome}${h.detail ? ` (${h.detail})` : ""}`,
        )
        .join("\n");
      const base = `Goal: ${goal}\n${hint ? `Hint: ${hint}\n` : ""}Recent actions:\n${recent || "(none)"}\nElements (ref | role | label):\n${renderElements(observation, maxElements)}`;
      let user = base;
      let lastError = "";
      for (let attempt = 0; attempt < 2; attempt++) {
        const parsed = parsePlanStep(await options.complete({ system: SYSTEM_PROMPT, user }));
        if (typeof parsed !== "string") {
          return parsed;
        }
        lastError = parsed;
        user = `${base}\nYour previous reply was invalid (${parsed}). Reply with one valid JSON object.`;
      }
      return { action: { kind: "fail", reason: `planner returned invalid output: ${lastError}` } };
    },
  };
}
