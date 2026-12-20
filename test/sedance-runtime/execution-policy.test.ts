import { describe, expect, it } from "vitest";
import { validateExecutionSpec } from "../../packages/sedance-runtime/src/execution-policy.js";
import type { ExecutionSpec } from "../../packages/sedance-runtime/src/contracts.js";

const base: ExecutionSpec = {
  runId: "run-1",
  ownerId: "owner-1",
  agentId: "agent-1",
  command: "printf hello",
  image: "registry.example/sedance-worker:1.0.0",
  mounts: [{ sourceRef: "workspace:run-1", target: "/workspace", readOnly: false }],
  environment: { LANG: "C.UTF-8" },
  credentialRefs: ["provider:owner-1:openai"],
  network: { mode: "none" },
  limits: { timeoutMs: 60_000, memoryMb: 512, cpuShares: 256, pids: 128 },
};

describe("SEDANCE execution policy", () => {
  it("accepts a bounded execution specification", () => {
    expect(() => validateExecutionSpec(base)).not.toThrow();
  });

  it("rejects raw secret-like environment variables", () => {
    expect(() => validateExecutionSpec({
      ...base, environment: { OPENAI_API_KEY: "do-not-accept-raw-secrets" },
    })).toThrow("Environment variable is not permitted");
  });

  it("rejects dangerous mount targets and path traversal", () => {
    expect(() => validateExecutionSpec({
      ...base, mounts: [{ sourceRef: "host-root", target: "/etc", readOnly: true }],
    })).toThrow("Mount target is not allowed");
    expect(() => validateExecutionSpec({
      ...base, mounts: [{ sourceRef: "workspace", target: "/workspace/../host", readOnly: false }],
    })).toThrow("normalized absolute");
  });

  it("requires an explicit non-empty network allowlist", () => {
    expect(() => validateExecutionSpec({
      ...base, network: { mode: "allowlist", hosts: [] },
    })).toThrow("allowlist cannot be empty");
  });
});
