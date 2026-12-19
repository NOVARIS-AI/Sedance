import { describe, expect, it } from "vitest";
import { validateExecutionSpec } from "../src/execution-policy.js";
import type { ExecutionSpec } from "../src/contracts.js";

const base: ExecutionSpec = {
  runId: "run-1", ownerId: "owner-1", agentId: "agent-1", command: "printf 'hello\\n'",
  image: "registry.example/sedance-worker@sha256:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  mounts: [{ sourceRef: "workspace:run-1", target: "/workspace", readOnly: false }],
  environment: { LANG: "C.UTF-8" }, credentialRefs: ["provider:owner-1:openai"],
  network: { mode: "none" },
  limits: { timeoutMs: 60_000, memoryMb: 512, cpuShares: 256, pids: 128 },
};

describe("SEDANCE execution policy", () => {
  it("accepts a bounded execution specification", () => { expect(() => validateExecutionSpec(base)).not.toThrow(); });
  it("requires immutable image digests and normalized safe workdirs", () => {
    expect(() => validateExecutionSpec({ ...base, image: "registry.example/sedance-worker:latest" })).toThrow("immutable sha256 digest");
    expect(() => validateExecutionSpec({ ...base, workdir: "/workspace/../etc" })).toThrow("normalized absolute");
    expect(() => validateExecutionSpec({ ...base, workdir: "/root/.ssh" })).toThrow("Mount target is not allowed");
  });
  it("rejects invalid network modes and local or IP-literal allowlist hosts", () => {
    expect(() => validateExecutionSpec({ ...base, network: { mode: "none", hosts: ["example.com"] } as any })).toThrow("mode none");
    expect(() => validateExecutionSpec({ ...base, network: { mode: "allowlist", hosts: ["metadata"] } })).toThrow("fully qualified hostname");
    expect(() => validateExecutionSpec({ ...base, network: { mode: "allowlist", hosts: ["localhost"] } })).toThrow("fully qualified hostname");
    expect(() => validateExecutionSpec({ ...base, network: { mode: "allowlist", hosts: ["api.example.local"] } })).toThrow("local or an IP literal");
    expect(() => validateExecutionSpec({ ...base, network: { mode: "allowlist", hosts: ["169.254.169.254"] } })).toThrow("local or an IP literal");
    expect(() => validateExecutionSpec({ ...base, network: { mode: "allowlist", hosts: ["127.0.0.1"] } })).toThrow("local or an IP literal");
    expect(() => validateExecutionSpec({ ...base, network: { mode: "unrestricted", hosts: [] } as any })).toThrow("mode must be none or allowlist");
  });

  it("rejects malformed environment and mount records at runtime", () => {
    expect(() => validateExecutionSpec({ ...base, environment: { PORT: 3000 } as any })).toThrow("must be a string");
    expect(() => validateExecutionSpec({ ...base, mounts: [{ sourceRef: "workspace", target: "/workspace" }] as any })).toThrow("Execution mount is invalid");
  });

  it("rejects raw secret-like environment variables", () => {
    expect(() => validateExecutionSpec({ ...base, environment: { OPENAI_API_KEY: "not-accepted" } })).toThrow("Environment variable is not permitted");
  });
  it("rejects dangerous mount targets and traversal", () => {
    expect(() => validateExecutionSpec({ ...base, mounts: [{ sourceRef: "host-root", target: "/etc", readOnly: true }] })).toThrow("Mount target is not allowed");
    expect(() => validateExecutionSpec({ ...base, mounts: [{ sourceRef: "host-etc", target: "/etc/ssh", readOnly: true }] })).toThrow("Mount target is not allowed");
    expect(() => validateExecutionSpec({ ...base, mounts: [{ sourceRef: "host-root", target: "/root/.ssh", readOnly: true }] })).toThrow("Mount target is not allowed");
    expect(() => validateExecutionSpec({ ...base, mounts: [{ sourceRef: "host-home", target: "/home/agent", readOnly: true }] })).toThrow("Mount target is not allowed");
    expect(() => validateExecutionSpec({ ...base, mounts: [{ sourceRef: "docker-socket", target: "/var/run/docker.sock", readOnly: true }] })).toThrow("Mount target is not allowed");
    expect(() => validateExecutionSpec({ ...base, mounts: [{ sourceRef: "path-dot", target: "/./etc/passwd", readOnly: true }] })).toThrow("normalized absolute");
    expect(() => validateExecutionSpec({ ...base, mounts: [{ sourceRef: "path-dot", target: "/workspace/./cache", readOnly: true }] })).toThrow("normalized absolute");
    expect(() => validateExecutionSpec({ ...base, mounts: [{ sourceRef: "workspace", target: "/workspace/../host", readOnly: false }] })).toThrow("normalized absolute");
  });
  it("requires an explicit non-empty network allowlist", () => {
    expect(() => validateExecutionSpec({ ...base, network: { mode: "allowlist", hosts: [] } })).toThrow("allowlist cannot be empty");
  });
});
