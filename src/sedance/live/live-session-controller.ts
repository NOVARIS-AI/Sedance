export type LiveMediaSource = "screen" | "microphone" | "camera";

export type LiveSessionStatus =
  | "created"
  | "awaiting_permission"
  | "live"
  | "paused"
  | "stopped"
  | "failed";

export type LiveSessionEventType =
  | "permission_requested"
  | "permission_granted"
  | "permission_denied"
  | "started"
  | "paused"
  | "resumed"
  | "assistant_interrupted"
  | "assistant_resumed"
  | "stopped"
  | "failed";

export interface LiveSessionEvent {
  readonly type: LiveSessionEventType;
  readonly at: number;
  readonly source?: LiveMediaSource;
  readonly detail?: string;
}

export interface LiveSessionSnapshot {
  readonly sessionId: string;
  readonly transport: "webrtc";
  readonly status: LiveSessionStatus;
  readonly permittedSources: readonly LiveMediaSource[];
  readonly assistantInterrupted: boolean;
  readonly events: readonly LiveSessionEvent[];
}

export interface LiveSessionController {
  snapshot(): LiveSessionSnapshot;
  requestPermission(source: LiveMediaSource): LiveSessionSnapshot;
  grantPermission(source: LiveMediaSource): LiveSessionSnapshot;
  denyPermission(source: LiveMediaSource, reason?: string): LiveSessionSnapshot;
  start(): LiveSessionSnapshot;
  pause(): LiveSessionSnapshot;
  resume(): LiveSessionSnapshot;
  interruptAssistant(reason?: string): LiveSessionSnapshot;
  resumeAssistant(): LiveSessionSnapshot;
  stop(reason?: string): LiveSessionSnapshot;
  fail(reason: string): LiveSessionSnapshot;
}

export function createLiveSessionController(options: {
  sessionId: string;
  now?: () => number;
}): LiveSessionController {
  const sessionId = options.sessionId.trim();
  if (!sessionId) throw new TypeError("sessionId must be non-empty");
  const now = options.now ?? Date.now;
  let status: LiveSessionStatus = "created";
  let assistantInterrupted = false;
  const requested = new Set<LiveMediaSource>();
  const permitted = new Set<LiveMediaSource>();
  const events: LiveSessionEvent[] = [];

  const ensureActive = () => {
    if (status === "stopped" || status === "failed") {
      throw new Error(`Live session is ${status}`);
    }
  };
  const record = (
    type: LiveSessionEventType,
    source?: LiveMediaSource,
    detail?: string,
  ) => {
    events.push({
      type,
      at: now(),
      ...(source ? { source } : {}),
      ...(detail ? { detail } : {}),
    });
  };
  const snapshot = (): LiveSessionSnapshot => ({
    sessionId,
    transport: "webrtc",
    status,
    permittedSources: [...permitted],
    assistantInterrupted,
    events: [...events],
  });

  return {
    snapshot,
    requestPermission(source) {
      ensureActive();
      if (permitted.has(source)) return snapshot();
      requested.add(source);
      status = "awaiting_permission";
      record("permission_requested", source);
      return snapshot();
    },
    grantPermission(source) {
      ensureActive();
      if (!requested.has(source)) {
        throw new Error(`Permission for ${source} was not requested`);
      }
      requested.delete(source);
      permitted.add(source);
      status = requested.size > 0 ? "awaiting_permission" : "created";
      record("permission_granted", source);
      return snapshot();
    },
    denyPermission(source, reason) {
      ensureActive();
      requested.delete(source);
      status = requested.size > 0 ? "awaiting_permission" : "created";
      record("permission_denied", source, reason);
      return snapshot();
    },
    start() {
      ensureActive();
      if (status !== "created") {
        throw new Error("Resolve all media permissions before starting the live session");
      }
      if (permitted.size === 0) {
        throw new Error("At least one media source must be explicitly permitted");
      }
      status = "live";
      record("started");
      return snapshot();
    },
    pause() {
      ensureActive();
      if (status !== "live") throw new Error("Only a live session can be paused");
      status = "paused";
      record("paused");
      return snapshot();
    },
    resume() {
      ensureActive();
      if (status !== "paused") throw new Error("Only a paused session can be resumed");
      status = "live";
      record("resumed");
      return snapshot();
    },
    interruptAssistant(reason) {
      ensureActive();
      if (status !== "live" && status !== "paused") {
        throw new Error("Assistant interruption requires an active live session");
      }
      assistantInterrupted = true;
      record("assistant_interrupted", undefined, reason);
      return snapshot();
    },
    resumeAssistant() {
      ensureActive();
      if (!assistantInterrupted) return snapshot();
      assistantInterrupted = false;
      record("assistant_resumed");
      return snapshot();
    },
    stop(reason) {
      if (status === "stopped") return snapshot();
      status = "stopped";
      requested.clear();
      assistantInterrupted = false;
      record("stopped", undefined, reason);
      return snapshot();
    },
    fail(reason) {
      if (status === "stopped" || status === "failed") return snapshot();
      status = "failed";
      requested.clear();
      assistantInterrupted = false;
      record("failed", undefined, reason);
      return snapshot();
    },
  };
}
