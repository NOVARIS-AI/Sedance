import type { ArtemisMcpToolName } from "./artemis-profile.js";

export type ArtemisTaskModel = "Flash" | "Pro";
export type ArtemisTaskStatus =
  | "pending"
  | "running"
  | "completed"
  | "failed"
  | "cancelled"
  | "unknown";

export interface ArtemisRunTaskInput {
  readonly taskDescription: string;
  /** Required by SEDANCE even though upstream permits automatic device choice. */
  readonly deviceSerial: string;
  readonly model?: ArtemisTaskModel;
  readonly lockedAppPackage?: string;
  readonly expectedOutputDescription?: string;
  readonly verificationLevel?: "off" | "final" | "checkpoints" | "strict";
  readonly explorerMode?: "flash" | "pro" | "ultra";
}

export interface ArtemisRunTaskArgs {
  readonly task_desc: string;
  readonly device_serial: string;
  readonly model: ArtemisTaskModel;
  readonly locked_app_package?: string;
  readonly expected_output_desc?: string;
  readonly verification_level?: "off" | "final" | "checkpoints" | "strict";
  readonly explorer_mode?: "flash" | "pro" | "ultra";
}

export interface ArtemisManageTaskArgs {
  readonly action: "status" | "stop" | "inject_instruction";
  readonly trace_id: string;
  readonly instruction?: string;
  readonly release_loop?: boolean;
}

export interface ArtemisRunTaskReceipt {
  readonly traceId: string;
  readonly status: ArtemisTaskStatus;
  readonly deviceSerial?: string;
  readonly error?: string;
}

/**
 * Build a run request only when the caller has an explicit target device.
 * This intentionally disables ARTEMIS's upstream automatic device selection.
 * App installation paths are not exposed by this adapter.
 */
export function buildArtemisRunTaskArgs(
  input: ArtemisRunTaskInput,
): ArtemisRunTaskArgs {
  const taskDescription = input.taskDescription.trim();
  if (!taskDescription) {
    throw new TypeError("ARTEMIS taskDescription must be non-empty");
  }
  if (taskDescription.length > 8_000) {
    throw new RangeError("ARTEMIS taskDescription must be at most 8000 characters");
  }

  const deviceSerial = input.deviceSerial.trim();
  if (!deviceSerial) {
    throw new TypeError("ARTEMIS deviceSerial is required; automatic device selection is disabled");
  }
  if (deviceSerial.length > 128 || !/^[A-Za-z0-9._:-]+$/.test(deviceSerial)) {
    throw new TypeError("ARTEMIS deviceSerial contains unsupported characters");
  }

  const model = input.model ?? "Flash";
  if (model === "Flash" && (input.verificationLevel || input.explorerMode)) {
    throw new TypeError("ARTEMIS Pro tuning options require model='Pro'");
  }

  const lockedAppPackage = input.lockedAppPackage?.trim();
  if (lockedAppPackage && !/^[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)+$/.test(lockedAppPackage)) {
    throw new TypeError("ARTEMIS lockedAppPackage must be a valid Android package name");
  }

  const expectedOutputDescription = input.expectedOutputDescription?.trim();
  if (expectedOutputDescription && model !== "Pro") {
    throw new TypeError("ARTEMIS expectedOutputDescription requires model='Pro'");
  }

  return {
    task_desc: taskDescription,
    device_serial: deviceSerial,
    model,
    ...(lockedAppPackage ? { locked_app_package: lockedAppPackage } : {}),
    ...(expectedOutputDescription ? { expected_output_desc: expectedOutputDescription } : {}),
    ...(input.verificationLevel ? { verification_level: input.verificationLevel } : {}),
    ...(input.explorerMode ? { explorer_mode: input.explorerMode } : {}),
  };
}

/** Validate task-control requests before they reach the MCP client. */
export function buildArtemisManageTaskArgs(
  input: ArtemisManageTaskArgs,
): ArtemisManageTaskArgs {
  const traceId = input.trace_id.trim();
  if (!traceId || traceId.length > 128 || !/^[A-Za-z0-9._:-]+$/.test(traceId)) {
    throw new TypeError("ARTEMIS trace_id must be a valid non-empty identifier");
  }
  if (input.action === "inject_instruction") {
    const instruction = input.instruction?.trim();
    if (!instruction && input.release_loop !== true) {
      throw new TypeError("ARTEMIS inject_instruction requires instruction or release_loop=true");
    }
    if (instruction && instruction.length > 4_000) {
      throw new RangeError("ARTEMIS instruction must be at most 4000 characters");
    }
    return {
      action: input.action,
      trace_id: traceId,
      ...(instruction ? { instruction } : {}),
      ...(input.release_loop === true ? { release_loop: true } : {}),
    };
  }
  if (input.action === "status" || input.action === "stop") {
    return { action: input.action, trace_id: traceId };
  }
  throw new TypeError("Unsupported ARTEMIS task action");
}

/**
 * Normalize the asynchronous receipt. A trace ID means accepted/trackable,
 * never that the delegated task has completed successfully.
 */
export function normalizeArtemisRunTaskReceipt(
  value: unknown,
): ArtemisRunTaskReceipt {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new TypeError("ARTEMIS run_task response must be an object");
  }
  const record = value as Record<string, unknown>;
  const traceId = typeof record.trace_id === "string" ? record.trace_id.trim() : "";
  if (!traceId) {
    throw new TypeError("ARTEMIS run_task response is missing trace_id");
  }
  const rawStatus = typeof record.status === "string" ? record.status.toLowerCase() : "";
  const status: ArtemisTaskStatus = rawStatus === "success"
    ? "completed"
    : rawStatus === "pending" || rawStatus === "running" ||
        rawStatus === "completed" || rawStatus === "failed" ||
        rawStatus === "cancelled"
      ? rawStatus
      : "unknown";
  const deviceSerial = typeof record.device_serial === "string"
    ? record.device_serial.trim() || undefined
    : undefined;
  const error = typeof record.error === "string" ? record.error : undefined;
  return {
    traceId,
    status,
    ...(deviceSerial ? { deviceSerial } : {}),
    ...(error ? { error } : {}),
  };
}

export function isArtemisTaskTerminal(status: ArtemisTaskStatus): boolean {
  return status === "completed" || status === "failed" || status === "cancelled";
}

/** Capability name is intentionally constrained to the reviewed upstream set. */
export function assertArtemisToolName(name: string): asserts name is ArtemisMcpToolName {
  if (
    name !== "mobile_run_task" &&
    name !== "mobile_manage_task" &&
    name !== "mobile_get_device_state" &&
    name !== "mobile_inspect_trace" &&
    name !== "mobile_diagnose"
  ) {
    throw new TypeError(`Unreviewed ARTEMIS MCP tool: ${name}`);
  }
}
