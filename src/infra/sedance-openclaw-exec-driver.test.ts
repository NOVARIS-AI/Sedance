import { describe, expect, it, vi } from "vitest";
import type { ExecutionSpec } from "../../packages/sedance-runtime/src/contracts.js";
import type { AnyAgentTool } from "../agents/tools/common.js";
import type { ExecToolDetails } from "../agents/bash-tools.exec-result.types.js";
import { OpenClawExecToolDriver } from "./sedance-openclaw-exec-driver.js";

const spec: ExecutionSpec = {
  runId: "run-42",
  ownerId: "owner-1",
  agentId: "agent-1",
  command: "printf 'hello\\n'",
  workdir: "/workspace",
  image: "registry.example/worker@sha256:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  mounts: [{ sourceRef: "workspace:owner-1", target: "/workspace", readOnly: true }],
  environment: { LANG: "C.UTF-8" },
  credentialRefs: [],
  network: { mode: "none" },
  limits: { timeoutMs: 5_000, memoryMb: 512, cpuShares: 256, pids: 64 },
};

function fakeExecTool(execute: (id: string, args: unknown, signal?: AbortSignal) => Promise<unknown>) {
  return { execute } as unknown as AnyAgentTool<ExecToolDetails>;
}

describe("OpenClawExecToolDriver", () => {
  it("uses the existing exec tool and returns its settled exit code", async () => {
    const execute = vi.fn(async () => ({
      content: [],
      details: {
        status: "completed",
        exitCode: 0,
        aggregated: "hello",
        durationMs: 4,
      },
    }));
    const assertSpecAdmitted = vi.fn();
    const driver = new OpenClawExecToolDriver({
      execTool: fakeExecTool(execute),
      assertSpecAdmitted,
    });

    const handle = await driver.start(spec);
    const result = await handle.result;
    const events = [];
    for await (const event of handle.events) events.push(event);

    expect(assertSpecAdmitted).toHaveBeenCalledWith(spec);
    expect(execute).toHaveBeenCalledWith(
      "run-42:exec",
      {
        command: spec.command,
        workdir: "/workspace",
        env: { LANG: "C.UTF-8" },
        timeoutSeconds: 5,
        awaitResults: true,
        background: false,
      },
      expect.any(AbortSignal),
    );
    expect(result).toEqual({ exitCode: 0 });
    expect(events.map((event) => event.type)).toEqual(["started", "stdout", "finished"]);
  });

  it("redacts common credentials and bounds command output", async () => {
    const execute = vi.fn(async () => ({
      content: [],
      details: {
        status: "completed",
        exitCode: 0,
        aggregated: [
          "API_KEY=secret-value",
          "Authorization: Bearer eyJhbGciOiJub25lIn0.eyJzdWIiOiIxMjMifQ.signature",
          "-----BEGIN PRIVATE KEY-----private-material-----END PRIVATE KEY-----",
        ].join("\\n") + "\\n" + "x".repeat(20_000),
        durationMs: 4,
      },
    }));
    const driver = new OpenClawExecToolDriver({
      execTool: fakeExecTool(execute),
      assertSpecAdmitted: vi.fn(),
    });
    const handle = await driver.start(spec);
    await handle.result;
    const events = [];
    for await (const event of handle.events) events.push(event);
    const output = events.find((event) => event.type === "stdout");
    expect(output?.chunk).not.toContain("secret-value");
    expect(output?.chunk).not.toContain("private-material");
    expect(output?.chunk).toContain("[REDACTED");
    expect(output?.chunk).toContain("[output truncated]");
    expect(output?.chunk?.length).toBeLessThanOrEqual(16_000 + 20);
  });

  it("validates execution specs even when the driver is called directly", async () => {
    const execute = vi.fn();
    const driver = new OpenClawExecToolDriver({
      execTool: fakeExecTool(execute),
      assertSpecAdmitted: vi.fn(),
    });
    await expect(driver.start({ ...spec, image: "registry.example/worker:latest" })).rejects.toThrow("immutable sha256 digest");
    expect(execute).not.toHaveBeenCalled();
  });

  it("fails closed when OpenClaw reports an approval-pending result", async () => {
    const execute = vi.fn(async () => ({
      content: [],
      details: {
        status: "approval-pending",
        approvalId: "approval-1",
        approvalSlug: "abc12345",
        expiresAtMs: Date.now() + 30_000,
        host: "sandbox",
        command: spec.command,
      },
    }));
    const driver = new OpenClawExecToolDriver({
      execTool: fakeExecTool(execute),
      assertSpecAdmitted: vi.fn(),
    });

    const handle = await driver.start(spec);
    await expect(handle.result).rejects.toThrow("requires approval");
  });

  it("requires the caller to admit the requested sandbox resources before exec", async () => {
    const execute = vi.fn();
    const assertSpecAdmitted = vi.fn(() => { throw new Error("sandbox resources not admitted"); });
    const driver = new OpenClawExecToolDriver({
      execTool: fakeExecTool(execute),
      assertSpecAdmitted,
    });

    await expect(driver.start(spec)).rejects.toThrow("sandbox resources not admitted");
    expect(execute).not.toHaveBeenCalled();
  });

  it("does not accept unresolved credential references", async () => {
    const execute = vi.fn();
    const driver = new OpenClawExecToolDriver({
      execTool: fakeExecTool(execute),
      assertSpecAdmitted: vi.fn(),
    });

    await expect(driver.start({ ...spec, credentialRefs: ["provider:owner-1:model"] })).rejects.toThrow(
      "Credential references must be resolved",
    );
    expect(execute).not.toHaveBeenCalled();
  });
});
