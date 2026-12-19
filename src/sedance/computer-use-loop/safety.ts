import type { ComputerAction, Observation } from "./types.js";

const SENSITIVE_LABEL =
  /\b(send|delete|remove|erase|pay|purchase|buy|order|transfer|submit|confirm|uninstall|sign out|log out|post|publish|export|share|install|permission|grant|reset|overwrite|replace|discard|revoke|checkout|payment)\b/i;
const ESCAPE_WINDOW_MS = 1000;

export function isSensitiveAction(action: ComputerAction, observation: Observation): boolean {
  if (action.kind === "click") {
    const target = observation.elements.find((element) => element.ref === action.ref);
    return SENSITIVE_LABEL.test(target?.label ?? "");
  }
  if (action.kind === "type") {
    return false;
  }
  if (action.kind === "key") {
    return /\b(cmd|command|ctrl|control|alt)\s*\+\s*(delete|backspace|w|q|f4)\b/i.test(action.keys);
  }
  return false;
}

export type KillSwitch = {
  signal: AbortSignal;
  stop(reason?: string): void;
  pressEscape(now?: number): void;
  userInput(): void;
  readonly stopped: boolean;
  readonly reason: string | undefined;
};

export function createKillSwitch(): KillSwitch {
  const controller = new AbortController();
  let lastEscape = Number.NEGATIVE_INFINITY;
  let reason: string | undefined;
  const stop = (why = "stopped") => {
    if (!controller.signal.aborted) {
      reason = why;
      controller.abort();
    }
  };
  return {
    signal: controller.signal,
    stop,
    pressEscape(now = Date.now()) {
      if (now - lastEscape <= ESCAPE_WINDOW_MS) {
        stop("escape-twice");
      }
      lastEscape = now;
    },
    userInput() {
      stop("user-takeover");
    },
    get stopped() {
      return controller.signal.aborted;
    },
    get reason() {
      return reason;
    },
  };
}

export function withReviewPause(
  approve: (action: ComputerAction, observation: Observation) => Promise<boolean>,
  options: { pauseMs: number; signal?: AbortSignal },
): (action: ComputerAction, observation: Observation) => Promise<boolean> {
  return async (action, observation) => {
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, options.pauseMs);
      options.signal?.addEventListener(
        "abort",
        () => {
          clearTimeout(timer);
          resolve();
        },
        { once: true },
      );
    });
    if (options.signal?.aborted) {
      return false;
    }
    return approve(action, observation);
  };
}
