/**
 * Ready-to-wire CUA desktop runtime factory.
 *
 * Supplies the native CUA adapter to SEDANCE's existing ComputerSession so
 * every planner action still passes through the shared safety/approval and
 * human-takeover lifecycle.
 */
import {
  createComputerSession,
  type ComputerRealtimeSource,
  type ComputerSafetyPolicy,
  type ComputerSessionObserver,
} from "./computer-use-session.js";
import {
  runComputerUiTask,
  type ComputerUiPlanner,
  type ComputerUiRunResult,
} from "./computer-use-orchestrator.js";
import {
  createCuaComputerUseAdapter,
  type CuaDriverClient,
  type CuaWindowTarget,
} from "./cua-driver-adapter.js";

export type CuaComputerUseRuntimeOptions = {
  client: CuaDriverClient;
  target: CuaWindowTarget;
  safety: ComputerSafetyPolicy;
  observer?: ComputerSessionObserver;
};

export function createCuaComputerUseRuntime(options: CuaComputerUseRuntimeOptions) {
  const { driver, executor } = createCuaComputerUseAdapter({
    client: options.client,
    target: options.target,
  });
  // CUA snapshots are pulled on demand by the goal loop; the shared session
  // still owns action serialization, approvals, cancellation and takeover.
  const source: ComputerRealtimeSource = {
    subscribeFrames: () => () => undefined,
  };
  const session = createComputerSession({
    source,
    executor,
    safety: options.safety,
    observer: options.observer,
  });
  session.start();

  return {
    session,
    driver,
    runTask(input: {
      goal: string;
      planner: ComputerUiPlanner;
      cursor?: "hidden" | "visible";
      signal?: AbortSignal;
      maxSteps?: number;
      onProgress?: Parameters<typeof runComputerUiTask>[0]["onProgress"];
    }): Promise<ComputerUiRunResult> {
      return runComputerUiTask({
        ...input,
        cursor: input.cursor ?? "hidden",
        driver,
        session,
      });
    },
    stop() {
      session.stop();
    },
    takeUserControl() {
      session.takeUserControl();
    },
    resumeAgentControl() {
      session.resumeAgentControl();
    },
  };
}
