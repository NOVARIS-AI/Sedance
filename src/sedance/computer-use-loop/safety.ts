import type { ComputerAction, Observation } from "./types.js";

const SENSITIVE_LABEL =
  /\b(send|delete|remove|erase|pay|purchase|buy|order|transfer|submit|confirm|uninstall|sign out|log out|post|publish|export|share|install|permission|grant|reset|overwrite|replace|discard|revoke|checkout|payment|save|apply|enable|disable|connect|disconnect|authorize|allow|accept|decline|sign in|log in|login|merge|deploy|commit|run|execute|enter|return|backspace)\b/i;
const ESCAPE_WINDOW_MS = 1000;

export function isSensitiveAction(action: ComputerAction, observation: Observation): boolean {
  if (action.kind === "click") {
    const target = observation.elements.find((element) => element.ref === action.ref);
    const label = target?.label?.trim() ?? "";
    return !target || !label || SENSITIVE_LABEL.test(label);
  }
  if (action.kind === "drag") {\n    return true;\n  }
  if (action.kind === "type") {
    return false;
  }
  if (action.kind === "key") {
    const keys = action.keys.trim().toLowerCase().replace(/\s+/g, "");
    if (/\b(cmd|command|ctrl|control|alt)\+.*(delete|backspace|w|q|f4)\b/i.test(keys)) {\n      return true;\n    }
    return !new Set(["tab", "escape", "esc", "arrowup", "arrowdown", "arrowleft", "arrowright", "up", "down", "left", "right"]).has(keys);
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
