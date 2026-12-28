import type { ComputerAction, ExecResult, Executor, Observation, Perceiver, UiElement } from "./types.js";

export type ComputerAct = (params: Record<string, unknown>, signal?: AbortSignal) => Promise<unknown>;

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
        label: [
          record.label, record.title, record.name, record.description,
          record.text, record.contentDescription, record.value, record.viewId,
        ].filter((value): value is string => typeof value === "string" && value.length > 0).join(" ") || undefined,
        value: str(record.value),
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

export function createCuaAdapters(options: { act: ComputerAct; windowRef: string }): {
  perceiver: Perceiver;
  executor: Executor;
} {
  let counter = 0;
  const { act, windowRef } = options;
  const perceiver: Perceiver = {
    async observe(signal?: AbortSignal) {
      signal?.throwIfAborted();
      const result = await act({ action: "get_window_state", windowRef }, signal);
      const id = (result as { observationId?: string } | null)?.observationId ?? `cua-${++counter}`;
      return { id, elements: parseCuaElements(result) } satisfies Observation;
    },
  };
  const executor: Executor = {
    async execute(action: ComputerAction, _observation, signal?: AbortSignal): Promise<ExecResult> {
      signal?.throwIfAborted();
      const params = toActParams(action, windowRef);
      if (!params) {
        return { ok: false, reason: "error", detail: `action "${action.kind}" is not supported by the desktop adapter` };
      }
      if (params.action === "wait") {
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(() => {
            signal?.removeEventListener("abort", onAbort);
            resolve();
          }, Number(params.ms) || 0);
          const onAbort = () => {
            clearTimeout(timer);
            reject(signal?.reason ?? new Error("Desktop action aborted."));
          };
          signal?.addEventListener("abort", onAbort, { once: true });
        });
        signal?.throwIfAborted();
        return { ok: true };
      }
      try {
        await act(params, signal);
        signal?.throwIfAborted();
        return { ok: true };
      } catch (error) {
        if (signal?.aborted) throw error;
        const detail = error instanceof Error ? error.message : String(error);
        return { ok: false, reason: STALE.test(detail) ? "stale_ref" : "error", detail };
      }
    },
  };
  return { perceiver, executor };
}

function toActParams(action: ComputerAction, windowRef: string): Record<string, unknown> | undefined {
  switch (action.kind) {
    case "click":
      return { action: "click", windowRef, elementRef: action.ref };
    case "type":
      return { action: "type", windowRef, text: action.text, ...(action.ref ? { elementRef: action.ref } : {}) };
    case "key":
      return { action: "key", windowRef, keys: action.keys };
    case "scroll":
      return {
        action: "scroll",
        windowRef,
        scrollDirection: action.direction,
        scrollAmount: action.amount ?? 3,
        ...(action.ref ? { elementRef: action.ref } : {}),
      };
    case "wait":
      return { action: "wait", ms: action.ms };
    default:
      return undefined;
  }
}
