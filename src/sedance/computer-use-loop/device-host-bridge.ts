import { runSedanceDeviceGoal, type SedanceDeviceTarget } from "./device-session.js";
import type { LlmComplete } from "./llm-planner.js";
import type { ApprovalGate } from "./types.js";
import type { OverlaySink } from "./overlay.js";
import {
  createSedanceHostBridge,
  type SedanceHostTaskRequest,
  type SedanceTaskController,
} from "./host-runtime-bridge.js";

export type SedanceDeviceTargetRequest = SedanceHostTaskRequest & {
  /** Allows native resolvers to cancel pairing/target lookup work promptly. */
  signal: AbortSignal;
};

/**
 * Connects the shared host lifecycle to Sedance's existing Android/desktop
 * observation and action loop. Native shells supply real transports; this
 * module never fabricates screen frames or OS input.
 */
export function createSedanceDeviceHostBridge(options: {
  resolveTarget(request: SedanceDeviceTargetRequest): SedanceDeviceTarget | Promise<SedanceDeviceTarget>;
  complete: LlmComplete;
  approve?: ApprovalGate;
  overlay?: OverlaySink;
  maxSteps?: number;
  controller?: SedanceTaskController;
}) {
  return createSedanceHostBridge({
    controller: options.controller,
    execute: async ({ goal, signal, readiness, sessionId, session }) => {
      if (signal.aborted) {
        throw new Error("Device target resolution cancelled.");
      }
      const target = await options.resolveTarget({ goal, readiness, sessionId, signal });
      // A resolver may not support AbortSignal. Never dispatch a late target
      // after the owning Sedance task has been stopped in the meantime.
      if (signal.aborted) {
        throw new Error("Device target resolution cancelled.");
      }
      if (target.kind !== readiness.platform) {
        throw new Error("Resolved device target does not match the approved platform.");
      }
      const result = await runSedanceDeviceGoal({
        target,
        goal,
        complete: options.complete,
        approve: options.approve,
        overlay: options.overlay,
        maxSteps: options.maxSteps,
        signal,
        holdIfPaused: () => session.waitUntilResumed(),
      });
      if (result.status === "done") return result;
      if (result.status === "aborted" && signal.aborted) {
        throw new Error(result.summary || "Device session interrupted.");
      }
      throw new Error(result.summary || `Device task ended with status: ${result.status}.`);
    },
  });
}
