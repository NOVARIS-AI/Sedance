import { Buffer } from "node:buffer";

export const LIVE_VIEW_MAX_FRAME_BYTES = 180 * 1024;
export const LIVE_VIEW_MAX_BASE64_CHARS = Math.ceil((LIVE_VIEW_MAX_FRAME_BYTES * 4) / 3) + 8;
export const LIVE_VIEW_MAX_DIMENSION = 4096;
export const LIVE_VIEW_MIN_FRAME_INTERVAL_MS = 900;
const LIVE_VIEW_SESSION_TTL_MS = 15_000;
const LIVE_VIEW_MAX_SESSIONS = 32;

export type LiveViewFrame = {
  sequence: number;
  capturedAtElapsedMs: number;
  width: number;
  height: number;
  mimeType: "image/jpeg";
  bytes: Buffer;
  receivedAtMs: number;
};

type LiveViewSession = {
  nodeId: string;
  connId: string;
  startedAtMs: number;
  lastFrameAtMs: number;
  lastSequence: number;
  latestFrame?: LiveViewFrame;
};

const sessions = new Map<string, LiveViewSession>();
const keyFor = (nodeId: string, connId: string) => `${nodeId}\0${connId}`;

function prune(now: number) {
  for (const [key, session] of sessions) {
    if (now - session.lastFrameAtMs > LIVE_VIEW_SESSION_TTL_MS) sessions.delete(key);
  }
  while (sessions.size > LIVE_VIEW_MAX_SESSIONS) {
    const oldest = sessions.keys().next().value;
    if (!oldest) break;
    sessions.delete(oldest);
  }
}

export function startLiveViewSession(nodeId: string, connId: string, now = Date.now()) {
  if (!nodeId || !connId) return false;
  prune(now);
  sessions.delete(keyFor(nodeId, connId));
  sessions.set(keyFor(nodeId, connId), {
    nodeId, connId, startedAtMs: now, lastFrameAtMs: now, lastSequence: -1,
  });
  prune(now);
  return true;
}

export function stopLiveViewSession(nodeId: string, connId: string) {
  return sessions.delete(keyFor(nodeId, connId));
}

export function acceptLiveViewFrame(
  nodeId: string,
  connId: string,
  payload: unknown,
  now = Date.now(),
): { ok: true; frame: LiveViewFrame } | { ok: false; reason: string } {
  prune(now);
  const session = sessions.get(keyFor(nodeId, connId));
  if (!session) return { ok: false, reason: "session_not_started" };
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { ok: false, reason: "invalid_payload" };
  }
  const value = payload as Record<string, unknown>;
  const { sequence, capturedAtElapsedMs, width, height, mimeType, data } = value;
  if (
    !Number.isSafeInteger(sequence) || (sequence as number) < 0 ||
    !Number.isSafeInteger(capturedAtElapsedMs) || (capturedAtElapsedMs as number) < 0 ||
    !Number.isSafeInteger(width) || (width as number) < 1 || (width as number) > LIVE_VIEW_MAX_DIMENSION ||
    !Number.isSafeInteger(height) || (height as number) < 1 || (height as number) > LIVE_VIEW_MAX_DIMENSION ||
    mimeType !== "image/jpeg" || typeof data !== "string" ||
    data.length === 0 || data.length > LIVE_VIEW_MAX_BASE64_CHARS ||
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(data)
  ) return { ok: false, reason: "invalid_frame" };
  const bytes = Buffer.from(data, "base64");
  if (bytes.length === 0 || bytes.length > LIVE_VIEW_MAX_FRAME_BYTES ||
      bytes.toString("base64") !== data) return { ok: false, reason: "frame_size_invalid" };
  if ((sequence as number) <= session.lastSequence) return { ok: false, reason: "stale_sequence" };
  if (now - session.lastFrameAtMs < LIVE_VIEW_MIN_FRAME_INTERVAL_MS) {
    return { ok: false, reason: "rate_limited" };
  }
  const frame: LiveViewFrame = {
    sequence: sequence as number,
    capturedAtElapsedMs: capturedAtElapsedMs as number,
    width: width as number,
    height: height as number,
    mimeType,
    bytes,
    receivedAtMs: now,
  };
  session.lastSequence = frame.sequence;
  session.lastFrameAtMs = now;
  session.latestFrame = frame;
  return { ok: true, frame };
}

export function getLiveViewFrame(nodeId: string, connId: string, now = Date.now()) {
  prune(now);
  return sessions.get(keyFor(nodeId, connId))?.latestFrame;
}

export function isLiveViewSessionActive(nodeId: string, connId: string, now = Date.now()) {
  prune(now);
  return sessions.has(keyFor(nodeId, connId));
}

export function clearLiveViewSessionsForTests() {
  sessions.clear();
}
