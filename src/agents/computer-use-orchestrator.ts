/**
 * Goal-driven desktop UI automation loop.
 *
 * The planner interprets the user's request and the current interface. The
 * driver supplies fresh accessibility + visual observations and dispatches
 * one grounded action at a time. Cursor visibility is optional and never
 * determines whether actions can execute.
 *
 * This module intentionally does not hard-code application coordinates or
 * pretend to understand an app from its name alone.
 */
import type {
  ComputerAction,
  ComputerActionResult,
  ComputerSession,
} from "./computer-use-session.js";

export type ComputerUiElement = {
  token: string;
  role: string;
  label: string;
  value?: string;
  enabled: boolean;
  actions: readonly string[];
  bounds?: { x: number; y: number; width: number; height: number };
  parentToken?: string;
};

export type ComputerUiSnapshot = {
  id: string;
  appName: string;
  windowTitle: string;
  capturedAtMs: number;
  width: number;
  height: number;
  /** Accessibility tree; may be empty for canvas/custom-rendered apps. */
  elements: readonly ComputerUiElement[];
  /** Screenshot bytes are passed through to the configured multimodal planner. */
  screenshot: Uint8Array;
  /** Driver-reported capture metadata; never infer background support. */
  capabilities: {
    accessibility: boolean;
    backgroundInput: boolean;
    screenshot: boolean;
  };
};

export type ComputerUiTarget =
  | { kind: "element"; token: string; snapshotId: string }
  | { kind: "pixel"; x: number; y: number; snapshotId: string };

export type ComputerUiIntent =
  | { kind: "click"; target: ComputerUiTarget; button?: "left" | "right" | "middle" }
  | { kind: "type"; text: string; target?: ComputerUiTarget }
  | { kind: "key"; key: string; modifiers?: readonly ("ctrl" | "alt" | "shift" | "meta")[] }
  | { kind: "scroll"; direction: "up" | "down" | "left" | "right"; amount?: number; target?: ComputerUiTarget }
  | { kind: "drag"; from: ComputerUiTarget; to: ComputerUiTarget; durationMs?: number }
  | { kind: "wait"; ms: number }
  | { kind: "finish"; summary: string };

export type ComputerUiPlanStep = {
  intent: ComputerUiIntent;
  explanation: string;
  /** Actions that publish, delete, purchase, grant permissions, or change accounts must be approved. */
  requiresApproval?: boolean;
};

export type ComputerUiPlanner = {
  /** Plan from the user goal and one current observation. Return ONE next action, not a stale multi-action script. */
  next(input: {
    goal: string;
    snapshot: ComputerUiSnapshot;
    previousAction?: ComputerActionResult;
    step: number;
    signal: AbortSignal;
  }): Promise<ComputerUiPlanStep>;
};

export type ComputerUiDriver = {
  observe(signal: AbortSignal): Promise<ComputerUiSnapshot>;
  /** Optional separate overlay. It may be hidden while the driver still acts. */
  setAgentCursor?(visible: boolean, target?: ComputerUiTarget): Promise<void>;
};

export type ComputerUiRunResult = {
  status: "completed" | "stopped" | "failed" | "limit_reached";
  summary: string;
  steps: number;
  lastSnapshotId?: string;
  lastAction?: ComputerActionResult;
};

export type ComputerUiRunOptions = {
  goal: string;
  planner: ComputerUiPlanner;
  driver: ComputerUiDriver;
  session: ComputerSession;
  signal?: AbortSignal;
  cursor: "hidden" | "visible";
  maxSteps?: number;
  maxSnapshotAgeMs?: number;
  onProgress?: (event: {
    step: number;
    message: string;
    snapshotId?: string;
    action?: ComputerAction;
    result?: ComputerActionResult;
  }) => void;
};

const MAX_GOAL_LENGTH = 8_000;
const MAX_TEXT_LENGTH = 8_192;
const MAX_STEPS = 80;
const MAX_WAIT_MS = 15_000;

function validateGoal(goal: string): void {
  if (typeof goal !== "string" || goal.trim().length === 0 || goal.length > MAX_GOAL_LENGTH) {
    throw new Error("A non-empty computer-use goal of at most 8,000 characters is required.");
  }
}

function assertFreshSnapshot(snapshot: ComputerUiSnapshot, maxAgeMs: number): void {
  if (!snapshot.id || !snapshot.appName || !Number.isFinite(snapshot.capturedAtMs)) {
    throw new Error("Desktop driver returned an invalid observation.");
  }
  if (snapshot.width < 1 || snapshot.height < 1 || !snapshot.screenshot?.byteLength) {
    throw new Error("Desktop observation must include a valid screenshot and dimensions.");
  }
  if (Date.now() - snapshot.capturedAtMs > maxAgeMs || snapshot.capturedAtMs > Date.now() + 5_000) {
    throw new Error("Desktop observation is stale; capture the interface again before acting.");
  }
}

function targetPayload(target: ComputerUiTarget, snapshot: ComputerUiSnapshot): Record<string, unknown> {
  if (!target.snapshotId) throw new Error("Every UI target must be bound to an observation.");
  if (target.snapshotId !== snapshot.id) throw new Error("UI target belongs to an old screenshot.");
  if (target.kind === "element") {
    if (!target.token) throw new Error("Accessibility target token is required.");
    const element = snapshot.elements.find((candidate) => candidate.token === target.token);
    if (!element || !element.enabled) throw new Error("Accessibility target is missing or disabled in the current snapshot.");
    return { targetKind: "element", elementToken: target.token, snapshotId: target.snapshotId };
  }
  if (!Number.isFinite(target.x) || !Number.isFinite(target.y) || target.x < 0 || target.y < 0 || target.x >= snapshot.width || target.y >= snapshot.height) {
    throw new Error("Pixel targets must use non-negative finite coordinates.");
  }
  return { targetKind: "pixel", x: target.x, y: target.y, snapshotId: target.snapshotId };
}

function toComputerAction(step: ComputerUiPlanStep, id: string, snapshot: ComputerUiSnapshot): ComputerAction | null {
  const intent = step.intent;
  const common = { id, requiresApproval: step.requiresApproval === true };
  switch (intent.kind) {
    case "click": {
      if (intent.target.snapshotId !== snapshot.id) throw new Error("Click target belongs to an old screenshot.");
      return { ...common, kind: "click", payload: { ...targetPayload(intent.target, snapshot), button: intent.button ?? "left" } };
    }
    case "type": {
      if (intent.text.length > MAX_TEXT_LENGTH) throw new Error("Text entry exceeds the 8,192-character limit.");
      if (intent.target && intent.target.snapshotId !== snapshot.id) throw new Error("Typing target belongs to an old screenshot.");
      return { ...common, kind: "type", payload: { text: intent.text, ...(intent.target ? targetPayload(intent.target, snapshot) : {}) } };
    }
    case "key":
      if (!intent.key.trim() || intent.key.length > 64) throw new Error("Invalid keyboard key.");
      return { ...common, kind: "key", payload: { key: intent.key, modifiers: intent.modifiers ?? [] } };
    case "scroll":
      if (intent.target && intent.target.snapshotId !== snapshot.id) throw new Error("Scroll target belongs to an old screenshot.");
      return { ...common, kind: "scroll", payload: { direction: intent.direction, amount: Math.max(1, Math.min(20, intent.amount ?? 3)), ...(intent.target ? targetPayload(intent.target, snapshot) : {}) } };
    case "drag":
      if (intent.from.snapshotId !== snapshot.id || intent.to.snapshotId !== snapshot.id) throw new Error("Drag endpoints must come from the same fresh screenshot.");
      return { ...common, kind: "drag", payload: { from: targetPayload(intent.from, snapshot), to: targetPayload(intent.to, snapshot), durationMs: Math.max(100, Math.min(5_000, intent.durationMs ?? 500)) } };
    case "wait":
      if (!Number.isInteger(intent.ms) || intent.ms < 0 || intent.ms > MAX_WAIT_MS) throw new Error("Wait must be between 0 and 15,000 milliseconds.");
      return null;
    case "finish":
      return null;
  }
}

function abortError(): Error {
  return new Error("Computer-use task was stopped.");
}

/**
 * Runs a observe -> plan-one-step -> safety-reviewed-action -> re-observe loop.
 * The existing ComputerSession remains the authority for approvals and
 * human takeover. No cursor is required for semantic accessibility actions.
 */
export async function runComputerUiTask(options: ComputerUiRunOptions): Promise<ComputerUiRunResult> {
  validateGoal(options.goal);
  const maxSteps = Math.max(1, Math.min(MAX_STEPS, options.maxSteps ?? 40));
  const maxSnapshotAgeMs = Math.max(1_000, Math.min(60_000, options.maxSnapshotAgeMs ?? 10_000));
  const controller = new AbortController();
  const abort = () => controller.abort();
  options.signal?.addEventListener("abort", abort, { once: true });
  let steps = 0;
  let previousAction: ComputerActionResult | undefined;
  let lastSnapshotId: string | undefined;

  try {
    if (!options.session.isRunning()) throw new Error("Computer session is not running.");
    if (options.signal?.aborted) throw abortError();
    await options.driver.setAgentCursor?.(options.cursor === "visible");

    while (steps < maxSteps) {
      if (controller.signal.aborted) return { status: "stopped", summary: "Stopped by user.", steps, lastSnapshotId, lastAction: previousAction };
      if (options.session.hasUserControl()) return { status: "stopped", summary: "User took control of the computer.", steps, lastSnapshotId, lastAction: previousAction };

      const snapshot = await options.driver.observe(controller.signal);
      assertFreshSnapshot(snapshot, maxSnapshotAgeMs);
      lastSnapshotId = snapshot.id;

      const plan = await options.planner.next({
        goal: options.goal,
        snapshot,
        previousAction,
        step: steps + 1,
        signal: controller.signal,
      });
      if (!plan || typeof plan.explanation !== "string") throw new Error("Planner returned an invalid next step.");
      if (plan.intent.kind === "finish") {
        return { status: "completed", summary: plan.intent.summary || "Task completed.", steps, lastSnapshotId, lastAction: previousAction };
      }
      if (plan.intent.kind === "wait") {
        const waitMs = plan.intent.ms;
        await new Promise<void>((resolve, reject) => {
          const onAbort = () => { clearTimeout(timer); reject(abortError()); };
          const timer = setTimeout(() => { controller.signal.removeEventListener("abort", onAbort); resolve(); }, waitMs);
          controller.signal.addEventListener("abort", onAbort, { once: true });
        });
        steps += 1;
        options.onProgress?.({ step: steps, message: plan.explanation, snapshotId: snapshot.id });
        continue;
      }

      if (options.cursor === "visible") {
        const cursorTarget = plan.intent.kind === "click" ? plan.intent.target
          : plan.intent.kind === "type" || plan.intent.kind === "scroll" ? plan.intent.target
          : plan.intent.kind === "drag" ? plan.intent.to
          : undefined;
        if (cursorTarget) await options.driver.setAgentCursor?.(true, cursorTarget);
      }
      const action = toComputerAction(plan, `sedance-ui-${steps + 1}`, snapshot);
      if (!action) throw new Error("Planner returned an unsupported action.");
      options.onProgress?.({ step: steps + 1, message: plan.explanation, snapshotId: snapshot.id, action });

      // The session applies the configured safety policy and pauses for approval.
      previousAction = await options.session.submitAction(action);
      if (previousAction.status !== "completed") {
        options.onProgress?.({ step: steps + 1, message: previousAction.message ?? "Action did not complete.", snapshotId: snapshot.id, action, result: previousAction });
        if (previousAction.status === "cancelled") {
          return { status: "stopped", summary: previousAction.message ?? "Action cancelled.", steps, lastSnapshotId, lastAction: previousAction };
        }
        return { status: "failed", summary: previousAction.message ?? "Action was not completed.", steps, lastSnapshotId, lastAction: previousAction };
      }
      steps += 1;
      options.onProgress?.({ step: steps, message: plan.explanation, snapshotId: snapshot.id, action, result: previousAction });
      // Deliberately loop back to a new observation before planning another action.
    }
    return { status: "limit_reached", summary: "Reached the configured action limit; inspect the current screen before continuing.", steps, lastSnapshotId, lastAction: previousAction };
  } catch (error) {
    if (controller.signal.aborted || options.signal?.aborted) {
      return { status: "stopped", summary: "Stopped by user.", steps, lastSnapshotId, lastAction: previousAction };
    }
    return { status: "failed", summary: error instanceof Error ? error.message : "Computer-use task failed.", steps, lastSnapshotId, lastAction: previousAction };
  } finally {
    options.signal?.removeEventListener("abort", abort);
    try { await options.driver.setAgentCursor?.(false); } catch { /* cursor cleanup must not mask the task result */ }
  }
}
