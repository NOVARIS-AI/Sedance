import { ExecutionCoordinator } from "../../packages/sedance-runtime/src/execution-coordinator.js";
import { OpenClawExecToolDriver, type OpenClawExecToolDriverOptions } from "./sedance-openclaw-exec-driver.js";
import type { ExecutionDriver, ExecutionEvent } from "../../packages/sedance-runtime/src/contracts.js";
import { SkillGovernance } from "../../packages/sedance-runtime/src/skill-governance.js";
import { TaskEngine } from "../../packages/sedance-runtime/src/task-engine.js";
import type { OpenClawStateDatabaseOptions } from "../state/openclaw-state-db-contract.js";
import { createOpenClawStateStores } from "./sedance-state-store.js";

export type OpenClawSedanceExecutionOptions = {
  /** Adapter over OpenClaw's admitted sandbox/approval/process lifecycle. */
  driver: ExecutionDriver;
  workerId: string;
  leaseMs?: number;
  onEvent?: (runId: string, event: ExecutionEvent) => void;
};

/**
 * Assemble SEDANCE task and skill services over OpenClaw's admitted persistent
 * state database. An execution coordinator is exposed only when the caller
 * supplies an adapter that delegates to OpenClaw's existing sandbox and
 * approval controls; this factory never creates a second process runtime.
 */
export function createOpenClawSedanceRuntime(
  options: OpenClawStateDatabaseOptions = {},
  execution?: OpenClawSedanceExecutionOptions,
) {
  const stores = createOpenClawStateStores(options);
  const tasks = new TaskEngine(stores.tasks);
  const skills = new SkillGovernance(stores.skills);
  return {
    tasks,
    skills,
    executions: execution
      ? new ExecutionCoordinator({
          tasks,
          driver: execution.driver,
          workerId: execution.workerId,
          leaseMs: execution.leaseMs,
          onEvent: execution.onEvent,
        })
      : undefined,
  };
}
\nexport function createOpenClawSedanceRuntimeWithExecTool(
  options: OpenClawStateDatabaseOptions = {},
  execution: OpenClawExecToolDriverOptions & {
    workerId: string;
    leaseMs?: number;
    onEvent?: (runId: string, event: ExecutionEvent) => void;
  },
) {
  return createOpenClawSedanceRuntime(options, {
    driver: new OpenClawExecToolDriver(execution),
    workerId: execution.workerId,
    leaseMs: execution.leaseMs,
    onEvent: execution.onEvent,
  });
}

export { OpenClawExecToolDriver };\n