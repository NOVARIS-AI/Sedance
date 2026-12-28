export type UiElement = {
  ref: string;
  role: string;
  label?: string;
  value?: string;
  enabled?: boolean;
  bounds?: { x: number; y: number; width: number; height: number };
};

export type Observation = {
  id: string;
  elements: UiElement[];
  summary?: string;
};

export type ComputerAction =
  | { kind: "click"; ref: string }
  | { kind: "type"; text: string; ref?: string }
  | { kind: "key"; keys: string }
  | { kind: "scroll"; direction: "up" | "down" | "left" | "right"; amount?: number; ref?: string }
  | { kind: "drag"; fromRef: string; toRef: string }
  | { kind: "navigate"; target: string }
  | { kind: "wait"; ms: number }
  | { kind: "done"; summary: string }
  | { kind: "fail"; reason: string };

export type ElementMatcher = { role?: string; label?: string };

export type Expectation = {
  appears?: ElementMatcher;
  disappears?: ElementMatcher;
  changed?: boolean;
};

export type PlanStep = {
  action: ComputerAction;
  expect?: Expectation;
};

export type HistoryEntry = {
  step: number;
  action: ComputerAction;
  outcome: "verified" | "unverified" | "stale" | "error" | "denied";
  detail?: string;
};

export type ExecResult =
  | { ok: true }
  | { ok: false; reason: "stale_ref" | "error"; detail?: string };

export type Perceiver = { observe(signal?: AbortSignal): Promise<Observation> };

export type Planner = {
  plan(input: {
    goal: string;
    observation: Observation;
    history: readonly HistoryEntry[];
    hint?: string;
  }): Promise<PlanStep>;
};

export type Executor = {
  execute(
    action: ComputerAction,
    observation: Observation,
    signal?: AbortSignal,
  ): Promise<ExecResult>;
};

export type ApprovalGate = (action: ComputerAction, observation: Observation) => Promise<boolean>;

export type RunOptions = {
  goal: string;
  perceiver: Perceiver;
  planner: Planner;
  executor: Executor;
  onPlan?: (step: PlanStep, observation: Observation) => void | Promise<void>;
  requiresApproval?: (action: ComputerAction, observation: Observation) => boolean;
  approve?: ApprovalGate;
  /** Blocks while paused; resolves true if it had to wait. */
  holdIfPaused?: () => Promise<boolean>;
  maxSteps?: number;
  maxStaleRetries?: number;
  maxNoProgress?: number;
  signal?: AbortSignal;
};

export type RunResult = {
  status: "done" | "failed" | "aborted" | "step_limit";
  summary: string;
  history: HistoryEntry[];
};
