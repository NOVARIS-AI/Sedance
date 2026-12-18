import { describe, expect, it } from "vitest";

import {
  createWorkflowRunController,
  createWorkflowStepIdempotencyKey,
} from "./workflow-run-controller.js";

describe("SEDANCE workflow run controller", () => {
  it("requires approval before a protected step can start", () => {
    const run = createWorkflowRunController({
      workflowId: "wf-1",
      runId: "run-1",
      steps: [{ id: "send", requiresApproval: true }],
    });
    run.start();
    expect(run.beginStep("send").status).toBe("waiting_approval");
    expect(() => run.completeStep("send")).toThrow(/not running/);
    expect(run.approveStep("send").steps[0]?.status).toBe("running");
    expect(run.completeStep("send").status).toBe("succeeded");
  });

  it("denies an unapproved step and makes the run terminal", () => {
    const run = createWorkflowRunController({
      workflowId: "wf-2",
      runId: "run-2",
      steps: [{ id: "delete", requiresApproval: true }],
    });
    run.start();
    run.beginStep("delete");
    expect(run.denyStep("delete", "user declined").status).toBe("cancelled");
    expect(() => run.start()).toThrow(/cancelled/);
  });

  it("retries only retryable idempotent steps within their attempt budget", () => {
    const run = createWorkflowRunController({
      workflowId: "wf-3",
      runId: "run-3",
      steps: [{ id: "read-data", idempotent: true, maxAttempts: 2 }],
    });
    run.start();
    run.beginStep("read-data");
    expect(run.failStep("read-data", "temporary", { retryable: true }).steps[0]).toMatchObject({
      status: "pending",
      attempt: 1,
    });
    run.beginStep("read-data");
    expect(run.failStep("read-data", "still down", { retryable: true }).status).toBe("failed");
  });

  it("does not retry non-idempotent side effects even when marked retryable", () => {
    const run = createWorkflowRunController({
      workflowId: "wf-4",
      runId: "run-4",
      steps: [{ id: "send-email", idempotent: false, maxAttempts: 4 }],
    });
    run.start();
    run.beginStep("send-email");
    expect(run.failStep("send-email", "outcome unknown", { retryable: true }).status).toBe("failed");
  });

  it("uses a stable idempotency key across attempts", () => {
    expect(createWorkflowStepIdempotencyKey("run / 1", "step A")).toBe(
      "sedance:run%20%2F%201:step%20A",
    );
  });

  it("cancels an active run and prevents later step execution", () => {
    const run = createWorkflowRunController({
      workflowId: "wf-5",
      runId: "run-5",
      steps: [{ id: "step" }],
    });
    run.start();
    run.beginStep("step");
    expect(run.cancel("user stop").status).toBe("cancelled");
    expect(run.snapshot().steps[0]?.status).toBe("cancelled");
  });
});
