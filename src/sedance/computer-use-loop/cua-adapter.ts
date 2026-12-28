import type {
  ComputerAction,
  ExecResult,
  Executor,
  Observation,
  Perceiver,
  UiElement,
} from "./types.js";

export type ComputerAct = (params: Record<string, unknown>) => Promise<unknown>;

const STALE = /stale|expired|revoked|unknown (element|ref)|no such (element|ref)|not found/i;
const MAX_NODES = 2000;
const MAX_DEPTH = 16;

function str(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

export function parseCuaElements(result: unknown): UiElement[] {
  const out: UiElement[] = [];
  const walk = (node: unknown, depth: number): void => {
    if (depth > MAX_DEPTH || out.length >= MAX_NODES || node === null || typeof node !== "object") {
      return;
    }
    if (Array.isArray(node)) {
      for (const child of node) {
        walk(child, depth + 1);
      }
      return;
    }
    const record = node as Record<string, unknown>;
    const ref = str(record.elementRef) ?? str(record.ref);
    if (ref) {
      out.push({
        ref,
        role: str(record.role) ?? "element",
        label:
          str(record.label) ?? str(record.title) ?? str(record.name) ?? str(record.description),
        value: str(record.value),
        ...(isBounds(record.bounds) ? { bounds: record.bounds } : {}),
        enabled: typeof record.enabled === "boolean" ? record.enabled : undefined,
      });
    }
    for (const child of Object.values(record)) {
      walk(child, depth + 1);
    }
  };
  walk(result, 0);
  return out;
}

function isBounds(value: unknown): value is NonNullable<UiElement["bounds"]> {
  const b = value as Record<string, unknown> | null;
  return Boolean(b) && ["x", "y", "width", "height"].every((key) => typeof b?.[key] === "number");
}

/** The computer tool nests results under `details.result`; direct transports do not. */
function unwrap(result: unknown): Record<string, unknown> {
  const outer = (result ?? {}) as Record<string, unknown>;
  return outer.result && typeof outer.result === "object"
    ? (outer.result as Record<string, unknown>)
    : outer;
}

function readObservationId(result: unknown): string | undefined {
  const inner = unwrap(result);
  const observation = inner.observation as Record<string, unknown> | undefined;
  return str(observation?.observationId) ?? str(inner.observationId);
}

export function createCuaAdapters(options: { act: ComputerAct; windowRef: string }): {
  perceiver: Perceiver;
  executor: Executor;
} {
  let counter = 0;
  let observationId: string | undefined;
  const { act, windowRef } = options;
  const perceiver: Perceiver = {
    async observe() {
      const result = await act({ action: "get_window_state", windowRef });
      observationId = readObservationId(result);
      return {
        id: observationId ?? `cua-${++counter}`,
        elements: parseCuaElements(unwrap(result)),
      } satisfies Observation;
    },
  };
  const executor: Executor = {
    async execute(action: ComputerAction): Promise<ExecResult> {
      if (action.kind === "wait") {
        await new Promise((resolve) => {
          setTimeout(resolve, action.ms);
        });
        return { ok: true };
      }
      const params = toActParams(action, windowRef);
      if (!params) {
        return {
          ok: false,
          reason: "error",
          detail: `action "${action.kind}" is not supported by the desktop adapter`,
        };
      }
      try {
        const result = await act({ ...params, ...(observationId ? { observationId } : {}) });
        const inner = unwrap(result);
        const refused = (result as { status?: unknown } | null)?.status === "refused";
        if (inner.ok === false || refused) {
          const detail = JSON.stringify(inner.details ?? inner);
          return { ok: false, reason: STALE.test(detail) ? "stale_ref" : "error", detail };
        }
        return { ok: true };
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        return { ok: false, reason: STALE.test(detail) ? "stale_ref" : "error", detail };
      }
    },
  };
  return { perceiver, executor };
}

/** Maps a planner action onto the `computer` tool's argument names. */
function toActParams(
  action: ComputerAction,
  windowRef: string,
): Record<string, unknown> | undefined {
  switch (action.kind) {
    case "click":
      return { action: "left_click", windowRef, elementRef: action.ref };
    case "type":
      return {
        action: "type",
        windowRef,
        text: action.text,
        ...(action.ref ? { elementRef: action.ref } : {}),
      };
    case "key":
      return { action: "key", windowRef, text: action.keys };
    case "scroll":
      return {
        action: "scroll",
        windowRef,
        scrollDirection: action.direction,
        scrollAmount: action.amount ?? 3,
        ...(action.ref ? { elementRef: action.ref } : {}),
      };
    default:
      return undefined;
  }
}
