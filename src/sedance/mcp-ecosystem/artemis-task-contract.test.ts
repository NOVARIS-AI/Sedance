import { describe, expect, it } from "vitest";

import {
  assertArtemisToolName,
  buildArtemisManageTaskArgs,
  buildArtemisRunTaskArgs,
  isArtemisTaskTerminal,
  normalizeArtemisRunTaskReceipt,
} from "./artemis-task-contract.js";

describe("ARTEMIS task contract", () => {
  it("requires an explicit device serial and never relies on automatic selection", () => {
    expect(() => buildArtemisRunTaskArgs({
      taskDescription: "Open the test app and report its title",
      deviceSerial: " ",
    })).toThrow(/deviceSerial is required/);
    expect(buildArtemisRunTaskArgs({
      taskDescription: "Open the test app and report its title",
      deviceSerial: "emulator-5554",
    })).toEqual({
      task_desc: "Open the test app and report its title",
      device_serial: "emulator-5554",
      model: "Flash",
    });
  });

  it("validates task descriptions, device serials and app package names", () => {
    expect(() => buildArtemisRunTaskArgs({
      taskDescription: " ",
      deviceSerial: "emulator-5554",
    })).toThrow(/taskDescription/);
    expect(() => buildArtemisRunTaskArgs({
      taskDescription: "Inspect screen",
      deviceSerial: "emulator 5554",
    })).toThrow(/deviceSerial/);
    expect(() => buildArtemisRunTaskArgs({
      taskDescription: "Inspect screen",
      deviceSerial: "emulator-5554",
      lockedAppPackage: "not a package",
    })).toThrow(/package name/);
  });

  it("allows Pro-only verification tuning only with the Pro model", () => {
    expect(() => buildArtemisRunTaskArgs({
      taskDescription: "Inspect test flow",
      deviceSerial: "emulator-5554",
      verificationLevel: "strict",
    })).toThrow(/model='Pro'/);
    expect(buildArtemisRunTaskArgs({
      taskDescription: "Inspect test flow",
      deviceSerial: "emulator-5554",
      model: "Pro",
      verificationLevel: "strict",
      explorerMode: "ultra",
      expectedOutputDescription: "Summarize verified observations",
    })).toMatchObject({
      model: "Pro",
      verification_level: "strict",
      explorer_mode: "ultra",
      expected_output_desc: "Summarize verified observations",
    });
  });

  it("validates task-management arguments and requires meaningful injected guidance", () => {
    expect(buildArtemisManageTaskArgs({
      action: "status",
      trace_id: "trace-123",
    })).toEqual({ action: "status", trace_id: "trace-123" });
    expect(() => buildArtemisManageTaskArgs({
      action: "inject_instruction",
      trace_id: "trace-123",
    })).toThrow(/requires instruction/);
    expect(buildArtemisManageTaskArgs({
      action: "inject_instruction",
      trace_id: "trace-123",
      release_loop: true,
    })).toEqual({
      action: "inject_instruction",
      trace_id: "trace-123",
      release_loop: true,
    });
    expect(() => buildArtemisManageTaskArgs({
      action: "stop",
      trace_id: " ",
    })).toThrow(/trace_id/);
  });

  it("treats a task receipt as asynchronous and requires its trace ID", () => {
    expect(normalizeArtemisRunTaskReceipt({
      trace_id: "trace-123",
      status: "running",
      device_serial: "emulator-5554",
    })).toEqual({
      traceId: "trace-123",
      status: "running",
      deviceSerial: "emulator-5554",
    });
    expect(() => normalizeArtemisRunTaskReceipt({ status: "completed" }))
      .toThrow(/missing trace_id/);
  });

  it("normalizes legacy success and keeps unknown statuses non-terminal", () => {
    expect(normalizeArtemisRunTaskReceipt({
      trace_id: "trace-123",
      status: "success",
    }).status).toBe("completed");
    expect(normalizeArtemisRunTaskReceipt({
      trace_id: "trace-123",
      status: "new-upstream-status",
    }).status).toBe("unknown");
    expect(isArtemisTaskTerminal("completed")).toBe(true);
    expect(isArtemisTaskTerminal("failed")).toBe(true);
    expect(isArtemisTaskTerminal("cancelled")).toBe(true);
    expect(isArtemisTaskTerminal("running")).toBe(false);
    expect(isArtemisTaskTerminal("unknown")).toBe(false);
  });

  it("rejects unknown upstream tool names", () => {
    expect(() => assertArtemisToolName("mobile_run_task")).not.toThrow();
    expect(() => assertArtemisToolName("mobile_new_tool")).toThrow(/Unreviewed/);
  });
});
