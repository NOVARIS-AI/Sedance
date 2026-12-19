import type { ExecutionDriver, ExecutionEvent, ExecutionHandle, ExecutionSpec } from "../../packages/sedance-runtime/src/contracts.js";
import type { AnyAgentTool } from "../agents/tools/common.js";
import type { ExecToolDetails } from "../agents/bash-tools.exec-result.types.js";
import { validateExecutionSpec } from "../../packages/sedance-runtime/src/execution-policy.js";

type ExecTool = AnyAgentTool<ExecToolDetails>;

export type OpenClawExecToolDriverOptions = {
  /** An exec tool instance created by OpenClaw for the already-admitted agent/session. */
  execTool: ExecTool;
  /**
   * Must verify that image, mounts and network requirements are satisfied by
   * the already-admitted sandbox context. It must throw rather than widen policy.
   */
  assertSpecAdmitted: (spec: ExecutionSpec) => void | Promise<void>;
};

const MAX_EXECUTION_OUTPUT_CHARS = 16_000;

function sanitizeExecutionOutput(output: string): string {
  const source = output.slice(0, MAX_EXECUTION_OUTPUT_CHARS * 4);
  const redacted = source
    .replace(/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY-----|$)/gu, "[REDACTED PRIVATE KEY]")
    .replace(/\bBearer\s+[A-Za-z0-9._~+/-]+=*/giu, "Bearer [REDACTED]")
    .replace(/\b(api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|password|secret|authorization)\b\s*[:=]\s*["']?([^\s,"']+)/giu, "$1=[REDACTED]")
    .replace(/\b(?:sk-[A-Za-z0-9_-]{12,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|xox[baprs]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16})\b/gu, "[REDACTED TOKEN]")
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/gu, "[REDACTED JWT]");
  const truncated = output.length > source.length || redacted.length > MAX_EXECUTION_OUTPUT_CHARS;
  return truncated
    ? redacted.slice(0, MAX_EXECUTION_OUTPUT_CHARS) + "\n[output truncated]"
    : redacted;
}

/** Small async event queue; event consumers cannot block process settlement. */
class ExecutionEventQueue implements AsyncIterable<ExecutionEvent> {
  private readonly values: ExecutionEvent[] = [];
  private readonly waiters: Array<() => void> = [];
  private ended = false;

  push(event: ExecutionEvent): void {
    if (this.ended) return;
    this.values.push(event);
    this.waiters.shift()?.();
  }

  close(): void {
    this.ended = true;
    for (const wake of this.waiters.splice(0)) wake();
  }

  async *[Symbol.asyncIterator](): AsyncIterator<ExecutionEvent> {
    while (this.values.length > 0 || !this.ended) {
      if (this.values.length > 0) {
        yield this.values.shift()!;
        continue;
      }
      await new Promise<void>((resolve) => this.waiters.push(resolve));
    }
  }
}

/**
 * Executes SEDANCE work through OpenClaw's normal exec tool. The supplied tool
 * instance retains its session-bound sandbox routing, approval policy,
 * process-supervisor ownership, environment sanitation and cancellation path.
 */
export class OpenClawExecToolDriver implements ExecutionDriver {
  readonly id = "openclaw-exec-tool";
  private readonly controllers = new Map<string, AbortController>();

  constructor(private readonly options: OpenClawExecToolDriverOptions) {}

  async start(spec: ExecutionSpec, signal?: AbortSignal): Promise<ExecutionHandle> {
    validateExecutionSpec(spec);
    if (spec.credentialRefs.length > 0) {
      throw new Error("Credential references must be resolved by the admitted OpenClaw session before execution");
    }
    await this.options.assertSpecAdmitted(spec);
    signal?.throwIfAborted();

    const handleId = `${spec.runId}:exec`;
    if (this.controllers.has(handleId)) throw new Error("An execution handle already exists for this task");
    const controller = new AbortController();
    this.controllers.set(handleId, controller);
    const combinedSignal = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
    const events = new ExecutionEventQueue();
    events.push({ type: "started", at: Date.now() });

    const result = (async () => {
      try {
        combinedSignal.throwIfAborted();
        const toolResult = await this.options.execTool.execute(
          handleId,
          {
            command: spec.command,
            ...(spec.workdir ? { workdir: spec.workdir } : {}),
            env: { ...spec.environment },
            timeoutSeconds: Math.max(1, Math.ceil(spec.limits.timeoutMs / 1_000)),
            awaitResults: true,
            background: false,
          },
          combinedSignal,
        );
        combinedSignal.throwIfAborted();
        const details = toolResult.details;
        if (!details) throw new Error("OpenClaw exec returned no structured execution result");
        if (details.status === "approval-pending" || details.status === "approval-unavailable") {
          throw new Error("OpenClaw exec requires approval; no command result was accepted");
        }
        if (details.status === "running") {
          throw new Error("OpenClaw exec returned before the foreground process settled");
        }
        if (typeof details.aggregated === "string" && details.aggregated.length > 0) {
          events.push({ type: "stdout", at: Date.now(), chunk: sanitizeExecutionOutput(details.aggregated) });
        }
        const reportedExitCode = details.exitCode ?? 1;
        const exitCode = details.status === "failed" && reportedExitCode === 0 ? 1 : reportedExitCode;
        events.push({ type: "finished", at: Date.now(), exitCode });
        return { exitCode };
      } finally {
        events.close();
        if (this.controllers.get(handleId) === controller) this.controllers.delete(handleId);
      }
    })();

    return { id: handleId, events, result };
  }

  async cancel(handleId: string, reason: string): Promise<void> {
    const controller = this.controllers.get(handleId);
    if (!controller) return;
    controller.abort(reason);
  }
}
