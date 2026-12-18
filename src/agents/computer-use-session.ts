/**
 * Transport-neutral real-time computer-use session.
 *
 * Platform adapters (Android Accessibility, macOS/Windows/Linux drivers, or a
 * remote browser) provide the media source and action executor. This layer
 * keeps media live, serializes agent actions, and gives user input priority.
 * Media is forwarded to observers and is not retained by this module.
 */

export type ComputerFrame = {
  sequence: number;
  capturedAtMs: number;
  mimeType: string;
  data: Uint8Array;
  /** Present for encoded video access units such as Screen Relay H.264 frames. */
  width?: number;
  height?: number;
};

export type ComputerAction = {
  id: string;
  kind: "click" | "type" | "key" | "scroll" | "drag";
  payload: Record<string, unknown>;
  requiresApproval?: boolean;
};

export type ComputerActionResult =
  | { status: "completed"; message?: string }
  | { status: "failed"; message: string }
  | { status: "cancelled"; message?: string }
  | { status: "awaiting_approval"; message?: string }
  | { status: "denied"; message: string };

export type ComputerSafetyDecision =
  | { decision: "allow" }
  | { decision: "approval_required"; reason: string }
  | { decision: "deny"; reason: string };

export interface ComputerRealtimeSource {
  subscribeFrames(listener: (frame: ComputerFrame) => void): () => void;
  subscribeAudio?(listener: (chunk: Uint8Array) => void): () => void;
}

export interface ComputerActionExecutor {
  execute(action: ComputerAction, signal: AbortSignal): Promise<ComputerActionResult>;
}

export interface ComputerSafetyPolicy {
  review(action: ComputerAction): Promise<ComputerSafetyDecision>;
}

export type ComputerSessionEvent =
  | { type: "frame"; sequence: number; capturedAtMs: number }
  | { type: "audio"; byteLength: number }
  | { type: "action_started"; actionId: string }
  | { type: "action_finished"; actionId: string; result: ComputerActionResult }
  | { type: "approval_requested"; actionId: string; reason: string }
  | { type: "user_control"; active: boolean }
  | { type: "session_stopped" };

export interface ComputerSessionObserver {
  onFrame?(frame: ComputerFrame): void;
  onAudioChunk?(chunk: Uint8Array): void;
  onEvent?(event: ComputerSessionEvent): void;
}

type PendingApproval = {
  action: ComputerAction;
  resolve: (result: ComputerActionResult) => void;
};

export type ComputerSession = {
  start(): void;
  stop(): void;
  takeUserControl(): void;
  resumeAgentControl(): void;
  submitAction(action: ComputerAction): Promise<ComputerActionResult>;
  approveAction(actionId: string): Promise<ComputerActionResult>;
  rejectAction(actionId: string, reason?: string): boolean;
  isRunning(): boolean;
  hasUserControl(): boolean;
};

const DEFAULT_MAX_ACTION_ID_LENGTH = 128;
const DEFAULT_MAX_QUEUED_ACTIONS = 8;

function validateAction(action: ComputerAction): string | undefined {
  if (!action.id || action.id.length > DEFAULT_MAX_ACTION_ID_LENGTH) {
    return "Action id is missing or too long";
  }
  if (!["click", "type", "key", "scroll", "drag"].includes(action.kind)) {
    return "Unsupported computer action";
  }
  if (!action.payload || typeof action.payload !== "object" || Array.isArray(action.payload)) {
    return "Action payload must be an object";
  }
  try {
    if (new TextEncoder().encode(JSON.stringify(action.payload)).byteLength > 32_768) {
      return "Action payload exceeds the 32 KiB limit";
    }
  } catch {
    return "Action payload must be JSON-serializable";
  }
  return undefined;
}

export function createComputerSession(options: {
  source: ComputerRealtimeSource;
  executor: ComputerActionExecutor;
  safety: ComputerSafetyPolicy;
  observer?: ComputerSessionObserver;
  maxQueuedActions?: number;
}): ComputerSession {
  const maxQueuedActions = Math.max(1, options.maxQueuedActions ?? DEFAULT_MAX_QUEUED_ACTIONS);
  const pendingApprovals = new Map<string, PendingApproval>();
  let running = false;
  let userControl = false;
  let unsubscribeFrames: (() => void) | undefined;
  let unsubscribeAudio: (() => void) | undefined;
  let activeAbort: AbortController | undefined;
  let queue: Promise<void> = Promise.resolve();
  let queuedActions = 0;

  const emit = (event: ComputerSessionEvent) => options.observer?.onEvent?.(event);

  const executeReviewed = async (action: ComputerAction): Promise<ComputerActionResult> => {
    if (!running) return { status: "cancelled", message: "Session is stopped" };
    if (userControl) return { status: "cancelled", message: "User has control" };

    let decision: ComputerSafetyDecision;
    try {
      decision = await options.safety.review(action);
    } catch {
      return { status: "denied", message: "Safety review failed; action was not executed" };
    }

    if (!running || userControl) {
      return { status: "cancelled", message: "User control changed during safety review" };
    }
    if (decision.decision === "deny") {
      return { status: "denied", message: decision.reason };
    }
    if (decision.decision === "approval_required" || action.requiresApproval) {
      return new Promise<ComputerActionResult>((resolve) => {
        pendingApprovals.set(action.id, { action, resolve });
        emit({
          type: "approval_requested",
          actionId: action.id,
          reason: decision.decision === "approval_required" ? decision.reason : "User approval required",
        });
      });
    }

    const abort = new AbortController();
    activeAbort = abort;
    emit({ type: "action_started", actionId: action.id });
    let result: ComputerActionResult;
    try {
      result = await options.executor.execute(action, abort.signal);
    } catch {
      result = abort.signal.aborted
        ? { status: "cancelled", message: "Action interrupted" }
        : { status: "failed", message: "Computer action failed" };
    } finally {
      if (activeAbort === abort) activeAbort = undefined;
    }
    emit({ type: "action_finished", actionId: action.id, result });
    return result;
  };

  const runApproved = async (action: ComputerAction): Promise<ComputerActionResult> => {
    if (!running || userControl) return { status: "cancelled", message: "Agent control is unavailable" };
    const abort = new AbortController();
    activeAbort = abort;
    emit({ type: "action_started", actionId: action.id });
    let result: ComputerActionResult;
    try {
      result = await options.executor.execute(action, abort.signal);
    } catch {
      result = abort.signal.aborted
        ? { status: "cancelled", message: "Action interrupted" }
        : { status: "failed", message: "Computer action failed" };
    } finally {
      if (activeAbort === abort) activeAbort = undefined;
    }
    emit({ type: "action_finished", actionId: action.id, result });
    return result;
  };

  return {
    start() {
      if (running) return;
      running = true;
      unsubscribeFrames = options.source.subscribeFrames((frame) => {
        if (!running) return;
        options.observer?.onFrame?.(frame);
        emit({ type: "frame", sequence: frame.sequence, capturedAtMs: frame.capturedAtMs });
      });
      unsubscribeAudio = options.source.subscribeAudio?.((chunk) => {
        if (!running) return;
        options.observer?.onAudioChunk?.(chunk);
        emit({ type: "audio", byteLength: chunk.byteLength });
      });
    },

    stop() {
      if (!running) return;
      running = false;
      activeAbort?.abort();
      activeAbort = undefined;
      unsubscribeFrames?.();
      unsubscribeAudio?.();
      unsubscribeFrames = undefined;
      unsubscribeAudio = undefined;
      for (const pending of pendingApprovals.values()) {
        pending.resolve({ status: "cancelled", message: "Session stopped" });
      }
      pendingApprovals.clear();
      emit({ type: "session_stopped" });
    },

    takeUserControl() {
      if (!running || userControl) return;
      userControl = true;
      activeAbort?.abort();
      for (const pending of pendingApprovals.values()) {
        pending.resolve({ status: "cancelled", message: "User took control" });
      }
      pendingApprovals.clear();
      emit({ type: "user_control", active: true });
    },

    resumeAgentControl() {
      if (!running || !userControl) return;
      userControl = false;
      emit({ type: "user_control", active: false });
    },

    submitAction(action) {
      const invalid = validateAction(action);
      if (invalid) return Promise.resolve({ status: "denied", message: invalid });
      if (!running) return Promise.resolve({ status: "cancelled", message: "Session is stopped" });
      if (userControl) return Promise.resolve({ status: "cancelled", message: "User has control" });
      if (queuedActions >= maxQueuedActions) {
        return Promise.resolve({ status: "denied", message: "Action queue is full" });
      }

      queuedActions += 1;
      let resolveResult!: (result: ComputerActionResult) => void;
      const resultPromise = new Promise<ComputerActionResult>((resolve) => {
        resolveResult = resolve;
      });
      queue = queue.then(async () => {
        try {
          resolveResult(await executeReviewed(action));
        } finally {
          queuedActions -= 1;
        }
      });
      return resultPromise;
    },

    async approveAction(actionId) {
      const pending = pendingApprovals.get(actionId);
      if (!pending) return { status: "denied", message: "No matching pending approval" };
      pendingApprovals.delete(actionId);
      const result = await runApproved(pending.action);
      pending.resolve(result);
      return result;
    },

    rejectAction(actionId, reason = "User rejected the action") {
      const pending = pendingApprovals.get(actionId);
      if (!pending) return false;
      pendingApprovals.delete(actionId);
      pending.resolve({ status: "denied", message: reason });
      return true;
    },

    isRunning: () => running,
    hasUserControl: () => userControl,
  };
}
