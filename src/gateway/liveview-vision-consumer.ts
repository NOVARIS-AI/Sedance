import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { runMediaUnderstandingFile } from "../media-understanding/runtime.js";
import type { OpenClawConfig } from "../config/types.js";
import {
  isLiveViewSessionActive,
  type LiveViewFrame,
} from "./liveview-frame-session.js";
import type { NodeEventContext } from "./server-node-events-types.js";

const MIN_VISION_INTERVAL_MS = 2_500;
const MAX_VISION_SESSIONS = 32;
const lastVisionAt = new Map<string, number>();
const inFlight = new Set<string>();
const previousObservations = new Map<string, { text: string; sequence: number; observedAtMs: number }>();

function sessionKey(nodeId: string, connId: string) {
  return `${nodeId}\0${connId}`;
}

function pruneVisionState() {
  while (lastVisionAt.size > MAX_VISION_SESSIONS) {
    const oldest = lastVisionAt.keys().next().value;
    if (!oldest) break;
    lastVisionAt.delete(oldest);
  }
}

async function describeFrame(frame: LiveViewFrame, cfg: OpenClawConfig, nodeId: string, previous?: { text: string; sequence: number }) {
  const directory = await mkdtemp(path.join(tmpdir(), "sedance-liveview-"));
  const filePath = path.join(directory, "frame.jpg");
  try {
    await writeFile(filePath, frame.bytes, { flag: "wx", mode: 0o600 });
    return await runMediaUnderstandingFile({
      capability: "image",
      filePath,
      mime: "image/jpeg",
      cfg,
      prompt:
        "Describe the currently visible app screen for a device-assistance agent. " +
        "Report visible app name, screen purpose, important text, controls and state changes. " +
        "Do not infer hidden content or claim an action was completed. Keep the observation concise.",
      scopeContext: {
        sessionKey: `node-${nodeId}`,
        channel: "node",
        chatType: "private",
      },
    });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

/**
 * Runs one bounded, single-flight vision request for a paired Live View session.
 * Frame bytes are staged only in a private temporary directory and removed in finally.
 */
export function consumeLiveViewFrame(params: {
  ctx: NodeEventContext;
  nodeId: string;
  connId: string;
  frame: LiveViewFrame;
  cfg: OpenClawConfig;
  now?: number;
}) {
  const key = sessionKey(params.nodeId, params.connId);
  const now = params.now ?? Date.now();
  if (inFlight.has(key)) return false;
  const last = lastVisionAt.get(key) ?? 0;
  if (now - last < MIN_VISION_INTERVAL_MS) return false;
  inFlight.add(key);
  lastVisionAt.set(key, now);
  pruneVisionState();

  void describeFrame(params.frame, params.cfg, params.nodeId)
    .then((result) => {
      if (!isLiveViewSessionActive(params.nodeId, params.connId)) return;
      const observation = result.text?.trim();
      if (!observation) return;
      params.ctx.broadcast(
        "node.liveview.observation",
        {
          nodeId: params.nodeId,
          sequence: params.frame.sequence,
          observedAtMs: Date.now(),
          text: observation.slice(0, 1_500),
          ...(result.provider ? { provider: result.provider } : {}),
          ...(result.model ? { model: result.model } : {}),
        },
        { dropIfSlow: true, sessionKeys: [`node-${params.nodeId}`] },
      );
    })
    .catch((error: unknown) => {
      params.ctx.logGateway.warn(
        `Live View vision failed for paired node ${params.nodeId}: ${error instanceof Error ? error.message : String(error)}`,
      );
    })
    .finally(() => {
      inFlight.delete(key);
    });
  return true;
}

export function resetLiveViewVisionSession(nodeId: string, connId: string) {\n  const key = sessionKey(nodeId, connId);\n  lastVisionAt.delete(key);\n  previousObservations.delete(key);\n}\n\nexport function clearLiveViewVisionStateForTests() {
  lastVisionAt.clear();
  inFlight.clear();
}
