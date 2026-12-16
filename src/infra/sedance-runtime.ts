import { SkillGovernance } from "../../packages/sedance-runtime/src/skill-governance.js";
import { TaskEngine } from "../../packages/sedance-runtime/src/task-engine.js";
import type { OpenClawStateDatabaseOptions } from "../state/openclaw-state-db-contract.js";
import { createOpenClawStateStores } from "./sedance-state-store.js";

/**
 * Assemble the SEDANCE-owned task and skill services over OpenClaw's admitted
 * persistent state database. Gateway handlers should depend on this factory
 * rather than creating private stores or opening database connections.
 */
export function createOpenClawSedanceRuntime(options: OpenClawStateDatabaseOptions = {}) {
  const stores = createOpenClawStateStores(options);
  return {
    tasks: new TaskEngine(stores.tasks),
    skills: new SkillGovernance(stores.skills),
  };
}
