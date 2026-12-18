/**
 * Native CUA Driver adapter contract for SEDANCE desktop sessions.
 *
 * CUA Driver is installed and supervised on the desktop host separately.
 * This adapter deliberately depends on a narrow typed client instead of
 * bundling a platform driver or pretending Screen Relay is equivalent.
 *
 * Upstream: https://github.com/trycua/cua
 * Docs: https://cua.ai/docs/cua-driver/concepts/how-cua-driver-works
 * CUA Driver uses accessibility element tokens first, then screenshot pixels;
 * window-scoped background actions can keep the user's physical pointer still.
 */
import type {
  ComputerAction,
  ComputerActionExecutor,
  ComputerActionResult,
} from "./computer-use-session.js";
import type {
  ComputerUiDriver,
  ComputerUiElement,
  ComputerUiSnapshot,
} from "./computer-use-orchestrator.js";

export type CuaWindowTarget = { pid: number; windowId: string };

export type CuaWindowState = {
  snapshotId: string;
  appName: string;
  windowTitle: string;
  capturedAtMs: number;
  width: number;
  height: number;
  elements: readonly ComputerUiElement[];
  screenshot: Uint8Array;
  backgroundInput: boolean;
};

export type CuaDriverClient = {
  getWindowState(input: CuaWindowTarget & { includeScreenshot: true; treeFormat: "elements" }): Promise<CuaWindowState>;
  click(input: CuaWindowTarget & {
    elementToken?: string;
    x?: number;
    y?: number;
    button: "left" | "right" | "middle";
    deliveryMode: "background";
  }): Promise<{ delivered: boolean; message?: string }>;
  typeText(input: CuaWindowTarget & {
    text: string;
    elementToken?: string;
    x?: number;
    y?: number;
    elementToken?: string;
    deliveryMode: "background";
  }): Promise<{ delivered: boolean; message?: string }>;
  pressKey(input: CuaWindowTarget & {
    key: string;
    deliveryMode: "background";
  }): Promise<{ delivered: boolean; message?: string }>;
  hotkey(input: CuaWindowTarget & {
    keys: readonly string[];
    deliveryMode: "background";
  }): Promise<{ delivered: boolean; message?: string }>;
  scroll(input: CuaWindowTarget & {
    direction: "up" | "down" | "left" | "right";
    amount: number;
    x?: number;
    y?: number;
    deliveryMode: "background";
  }): Promise<{ delivered: boolean; message?: string }>;
  drag(input: CuaWindowTarget & {
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
    durationMs: number;
    deliveryMode: "background";
  }): Promise<{ delivered: boolean; message?: string }>;
  setAgentCursorEnabled(input: CuaWindowTarget & { enabled: boolean }): Promise<void>;
  moveAgentCursor?(input: CuaWindowTarget & { x: number; y: number; cursorId: string; scope: "window" }): Promise<void>;
};

function readTarget(payload: Record<string, unknown>, snapshotId: string): {
  elementToken?: string;
  x?: number;
  y?: number;
} {
  if (payload.snapshotId !== snapshotId) throw new Error("Action was grounded in a stale desktop snapshot.");
  if (payload.targetKind === "element") {
    if (typeof payload.elementToken !== "string" || !payload.elementToken) {
      throw new Error("Accessibility element token is missing.");
    }
    return { elementToken: payload.elementToken };
  }
  if (payload.targetKind === "pixel") {
    if (typeof payload.x !== "number" || typeof payload.y !== "number") {
      throw new Error("Pixel action requires coordinates from the observed screenshot.");
    }
    return { x: payload.x, y: payload.y };
  }
  throw new Error("Desktop action must identify an accessibility element or screenshot pixel.");
}

function delivered(result: { delivered: boolean; message?: string }): ComputerActionResult {
  return result.delivered
    ? { status: "completed", message: result.message }
    : { status: "failed", message: result.message ?? "CUA Driver did not deliver the action." };
}

export function createCuaComputerUseAdapter(options: {
  client: CuaDriverClient;
  target: CuaWindowTarget;
}): { driver: ComputerUiDriver; executor: ComputerActionExecutor } {
  let latestSnapshotId: string | undefined;
  let latestState: CuaWindowState | undefined;

  const driver: ComputerUiDriver = {
    async observe(signal) {
      if (signal.aborted) throw new Error("Observation cancelled.");
      const state = await options.client.getWindowState({
        ...options.target,
        includeScreenshot: true,
        treeFormat: "elements",
      });
      if (signal.aborted) throw new Error("Observation cancelled.");
      latestSnapshotId = state.snapshotId;
      latestState = state;
      const snapshot: ComputerUiSnapshot = {
        id: state.snapshotId,
        appName: state.appName,
        windowTitle: state.windowTitle,
        capturedAtMs: state.capturedAtMs,
        width: state.width,
        height: state.height,
        elements: state.elements,
        screenshot: state.screenshot,
        capabilities: {
          accessibility: state.elements.length > 0,
          backgroundInput: state.backgroundInput,
          screenshot: state.screenshot.byteLength > 0,
        },
      };
      return snapshot;
    },
    async setAgentCursor(visible, target) {
      await options.client.setAgentCursorEnabled({ ...options.target, enabled: visible });
      if (!visible || !target || !options.client.moveAgentCursor || !latestState) return;
      if (target.snapshotId !== latestState.snapshotId) return;
      let point: { x: number; y: number } | undefined;
      if (target.kind === "pixel") {
        point = { x: target.x, y: target.y };
      } else {
        const element = latestState.elements.find((candidate) => candidate.token === target.token);
        if (element?.bounds) {
          point = {
            x: element.bounds.x + element.bounds.width / 2,
            y: element.bounds.y + element.bounds.height / 2,
          };
        }
      }
      if (point) {
        await options.client.moveAgentCursor({
          ...options.target,
          ...point,
          cursorId: "sedance",
          scope: "window",
        });
      }
    },
  };

  const executor: ComputerActionExecutor = {
    async execute(action: ComputerAction, signal): Promise<ComputerActionResult> {
      if (signal.aborted) return { status: "cancelled", message: "Action cancelled." };
      if (!latestSnapshotId) return { status: "failed", message: "Observe the desktop before acting." };
      const payload = action.payload;
      try {
        switch (action.kind) {
          case "click": {
            const target = readTarget(payload, latestSnapshotId);
            const button = payload.button === "right" || payload.button === "middle" ? payload.button : "left";
            return delivered(await options.client.click({
              ...options.target, ...target, button, deliveryMode: "background",
            }));
          }
          case "type": {
            if (typeof payload.text !== "string" || payload.text.length > 8_192) {
              return { status: "failed", message: "Text entry must be a string up to 8,192 characters." };
            }
            const target = payload.targetKind
              ? readTarget(payload, latestSnapshotId)
              : {};
            return delivered(await options.client.typeText({
              ...options.target, ...target, text: payload.text, deliveryMode: "background",
            }));
          }
          case "key": {
            const key = payload.key;
            const modifiers = Array.isArray(payload.modifiers)
              ? payload.modifiers.filter((item): item is string => typeof item === "string")
              : [];
            if (typeof key !== "string" || !key.trim()) return { status: "failed", message: "Keyboard key is required." };
            return delivered(modifiers.length
              ? await options.client.hotkey({ ...options.target, keys: [...modifiers, key], deliveryMode: "background" })
              : await options.client.pressKey({ ...options.target, key, deliveryMode: "background" }));
          }
          case "scroll": {
            const directions = ["up", "down", "left", "right"] as const;
            if (!directions.includes(payload.direction as (typeof directions)[number])) {
              return { status: "failed", message: "Unsupported scroll direction." };
            }
            const target = payload.targetKind ? readTarget(payload, latestSnapshotId) : {};
            return delivered(await options.client.scroll({
              ...options.target,
              direction: payload.direction as (typeof directions)[number],
              amount: typeof payload.amount === "number" ? Math.max(1, Math.min(20, payload.amount)) : 3,
              ...(target.x !== undefined ? { x: target.x } : {}),
              ...(target.y !== undefined ? { y: target.y } : {}),
              ...(target.elementToken ? { elementToken: target.elementToken } : {}),
              deliveryMode: "background",
            }));
          }
          case "drag": {
            const from = payload.from;
            const to = payload.to;
            if (!from || typeof from !== "object" || !to || typeof to !== "object") {
              return { status: "failed", message: "Drag requires grounded from/to screenshot points." };
            }
            const fromRecord = from as Record<string, unknown>;
            const toRecord = to as Record<string, unknown>;
            const resolvePoint = (record: Record<string, unknown>) => {
              if (record.snapshotId !== latestSnapshotId) return undefined;
              if (record.targetKind === "pixel" && typeof record.x === "number" && typeof record.y === "number") {
                return { x: record.x, y: record.y };
              }
              if (record.targetKind === "element" && typeof record.elementToken === "string") {
                const bounds = latestState?.elements.find((element) => element.token === record.elementToken)?.bounds;
                if (bounds) return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
              }
              return undefined;
            };
            const fromPoint = resolvePoint(fromRecord);
            const toPoint = resolvePoint(toRecord);
            if (!fromPoint || !toPoint) {
              return { status: "failed", message: "Drag endpoints must resolve from the latest screenshot or accessibility tree." };
            }
            return delivered(await options.client.drag({
              ...options.target,
              fromX: fromPoint.x,
              fromY: fromPoint.y,
              toX: toPoint.x,
              toY: toPoint.y,
              durationMs: typeof payload.durationMs === "number" ? Math.max(100, Math.min(5_000, payload.durationMs)) : 500,
              deliveryMode: "background",
            }));
          }
        }
      } catch (error) {
        return { status: "failed", message: error instanceof Error ? error.message : "CUA Driver action failed." };
      }
    },
  };

  return { driver, executor };
}
