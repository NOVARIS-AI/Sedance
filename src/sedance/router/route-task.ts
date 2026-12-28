import type { LlmComplete } from "../computer-use-loop/index.js";

export type Surface = "whiteboard" | "browser" | "app";
export type TaskStep = {
  id: string;
  surface: Surface;
  goal: string;
  app?: string;
  dependsOn: string[];
};
export type StepOutcome = { ok: boolean; summary: string };
export type SurfaceHandler = (
  step: TaskStep,
  context: ReadonlyMap<string, StepOutcome>,
  signal?: AbortSignal,
) => Promise<StepOutcome>;

const SURFACES = new Set<string>(["whiteboard", "browser", "app"]);
const MAX_STEPS = 12;

const SYSTEM_PROMPT = `Split the user's instruction into ordered steps. Reply with ONE JSON object and nothing else:
{"steps":[{"id":"s1","surface":"whiteboard|browser|app","goal":"...","app":"name, only for app","dependsOn":["ids"]}]}
"whiteboard": drawing, diagrams, charts, simulations, 3D, presenting information.
"browser": anything on a website. "app": anything that must happen in a named application.
If an operation belongs in a real application, route it there; never imitate it on the whiteboard.`;

export function parseRoute(raw: string): TaskStep[] | string {
  let value: { steps?: unknown };
  try {
    value = JSON.parse(/\{[\s\S]*\}/.exec(raw)?.[0] ?? "") as { steps?: unknown };
  } catch {
    return "invalid JSON";
  }
  const list = value?.steps;
  if (!Array.isArray(list) || list.length === 0 || list.length > MAX_STEPS) {
    return `"steps" must hold 1-${MAX_STEPS} items`;
  }
  const seen = new Set<string>();
  const steps: TaskStep[] = [];
  for (const item of list as Record<string, unknown>[]) {
    const { id, surface, goal, app } = item ?? {};
    const dependsOn = Array.isArray(item?.dependsOn) ? (item.dependsOn as unknown[]) : [];
    if (typeof id !== "string" || !id || seen.has(id)) {
      return "each step needs a unique id";
    }
    if (typeof surface !== "string" || !SURFACES.has(surface)) {
      return `unknown surface "${String(surface)}"`;
    }
    if (typeof goal !== "string" || !goal) {
      return `step ${id} has no goal`;
    }
    if (surface === "app" && (typeof app !== "string" || !app)) {
      return `step ${id} must name its application`;
    }
    if (!dependsOn.every((dep): dep is string => typeof dep === "string" && seen.has(dep))) {
      return `step ${id} depends on a step that does not come before it`;
    }
    seen.add(id);
    steps.push({
      id,
      surface: surface as Surface,
      goal,
      dependsOn,
      ...(typeof app === "string" ? { app } : {}),
    });
  }
  return steps;
}

export async function planRoute(instruction: string, complete: LlmComplete): Promise<TaskStep[]> {
  let problem = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const user = problem
      ? `${instruction}\n\nYour last reply was rejected: ${problem}.`
      : instruction;
    const parsed = parseRoute(await complete({ system: SYSTEM_PROMPT, user }));
    if (typeof parsed !== "string") {
      return parsed;
    }
    problem = parsed;
  }
  throw new Error(`could not route the task: ${problem}`);
}

/** Runs steps in order. A missing handler or failed step ends the task; no surface substitutes for another. */
export async function runRoute(
  steps: readonly TaskStep[],
  handlers: Partial<Record<Surface, SurfaceHandler>>,
  signal?: AbortSignal,
): Promise<{ ok: boolean; results: Map<string, StepOutcome> }> {
  const results = new Map<string, StepOutcome>();
  for (const step of steps) {
    if (signal?.aborted) {
      return { ok: false, results };
    }
    const handler = handlers[step.surface];
    const outcome = handler
      ? await handler(step, new Map(step.dependsOn.map((id) => [id, results.get(id)!])), signal)
      : { ok: false, summary: `${step.surface} is not available on this device` };
    results.set(step.id, outcome);
    if (!outcome.ok) {
      return { ok: false, results };
    }
  }
  return { ok: true, results };
}
