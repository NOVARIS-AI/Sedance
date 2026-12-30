import type { ComputerAction, ExecResult, Executor, Observation, Perceiver } from "./types.js";

export type AndroidInvoke = (op: string, args: Record<string, unknown>, signal?: AbortSignal) => Promise<unknown>;

type SnapshotNode = {
  ref: string;
  role?: string;
  text?: string | null;
  contentDescription?: string | null;
  enabled?: boolean;
};

const GLOBAL_KEYS: Record<string, string> = {
  back: "back",
  home: "home",
  recents: "recents",
  notifications: "notifications",
};

export function createAndroidAdapters(options: { invoke: AndroidInvoke }): {
  perceiver: Perceiver;
  executor: Executor;
} {
  const { invoke } = options;
  const perceiver: Perceiver = {
    async observe(signal?: AbortSignal): Promise<Observation> {
      signal?.throwIfAborted();
      const snapshot = (await invoke("snapshot", {}, signal)) as { id: string; nodes?: SnapshotNode[] };
      if (!snapshot || typeof snapshot.id !== "string" || !snapshot.id.trim()) {
        throw new Error("Android returned an invalid or stale UI snapshot.");
      }
      signal?.throwIfAborted();
      return {
        id: snapshot.id,
        elements: (snapshot.nodes ?? []).map((node) => ({
          ref: node.ref,
          role: node.role ?? "node",
          label: node.text || node.contentDescription || undefined,
          enabled: node.enabled,
        })),
      };
    },
  };
  const executor: Executor = {
    async execute(action: ComputerAction, _observation, signal?: AbortSignal): Promise<ExecResult> {
      signal?.throwIfAborted();
      const call = toCall(action);
      if (!call) {
        return { ok: false, reason: "error", detail: `action "${action.kind}" is not supported on Android` };
      }
      try {
        const result = (await invoke(call.op, call.args, signal)) as { ok?: boolean; code?: string; error?: string } | undefined;
        signal?.throwIfAborted();
        if (result && result.ok === false) {
          const stale = /stale|not_found|node_gone/i.test(result.code ?? result.error ?? "");
          return { ok: false, reason: stale ? "stale_ref" : "error", detail: result.error ?? result.code };
        }
        return { ok: true };
      } catch (error) {
        if (signal?.aborted) throw error;
        return { ok: false, reason: "error", detail: error instanceof Error ? error.message : String(error) };
      }
    },
  };
  return { perceiver, executor };
}

function toCall(action: ComputerAction): { op: string; args: Record<string, unknown> } | undefined {
  switch (action.kind) {
    case "click":
      return { op: "activate", args: { ref: action.ref } };
    case "type":
      return action.ref ? { op: "setText", args: { ref: action.ref, text: action.text } } : undefined;
    case "scroll":
      return { op: "scroll", args: { direction: action.direction, amount: action.amount, ref: action.ref } };
    case "key": {
      const global = GLOBAL_KEYS[action.keys.toLowerCase()];
      return global ? { op: "globalAction", args: { action: global } } : undefined;
    }
    case "wait":
      return { op: "wait", args: { ms: action.ms } };
    default:
      return undefined;
  }
}
