import { Type } from "typebox";
import { renderBoardFragment } from "../../sedance/whiteboard/page.js";
import { createBoard, type SceneOp } from "../../sedance/whiteboard/scene.js";
import type { AnyAgentTool } from "./common.js";

const MAX_BOARDS = 50;

export type GeneratedWhiteboardModel = {
  id: string;
  kind: "model3d";
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
  modelUrl: string;
  provider: "tripo";
  taskId: string;
  assetPath?: string;
  rigTaskId?: string;
  rigType?: string;
  animationUrls?: { name: string; modelUrl: string; assetPath?: string }[];
};
// Boards live for the life of the process, so follow-up calls can edit what was drawn.
const boards = new Map<string, ReturnType<typeof createBoard>>();

function boardFor(key: string): ReturnType<typeof createBoard> {
  const existing = boards.get(key);
  if (existing) {
    return existing;
  }
  const board = createBoard();
  boards.set(key, board);
  const oldest = boards.keys().next().value;
  if (boards.size > MAX_BOARDS && oldest !== undefined) {
    boards.delete(oldest);
  }
  return board;
}

/** Adds a completed Arial model to the same session board used by the Whiteboard tool. */
export function addGeneratedModelToWhiteboard(boardKey: string, model: GeneratedWhiteboardModel) {
  return boardFor(boardKey).apply([{ op: "add", item: model }]);
}

/** Draws on the Sedance Whiteboard and shows it through the existing widget surface. */
export function createWhiteboardTool(options: {
  showWidget: AnyAgentTool;
  boardKey: string;
}): AnyAgentTool {
  const { showWidget, boardKey } = options;
  return {
    label: "Whiteboard",
    name: "whiteboard",
    executionMode: "sequential",
    ...(showWidget.requiredClientCaps ? { requiredClientCaps: showWidget.requiredClientCaps } : {}),
    description:
      "Draw diagrams, charts and interactive 3D model previews on the session Whiteboard. Users can drag, resize, orbit and zoom supported 3D assets. " +
      "Operations apply to this session's board: " +
      '{"op":"add","item":{"id","kind":"rect|ellipse|text|bars|model3d","x","y","width","height","label"?,"data"?:[{"label","value"}]}}, ' +
      '{"op":"add","item":{"id","kind":"arrow","from","to"}}, {"op":"update","id","patch"}, {"op":"remove","id"}. ' +
      "model3d items include an HTTPS modelUrl, Tripo taskId, and optional saved assetPath and animation metadata. " +
      "The visible area is about 600 by 480. Changes the user makes on screen are not reported back. " +
      "Do not imitate an application here: if the task belongs in a real app or website, use it.",
    parameters: Type.Object({
      ops: Type.Array(Type.Record(Type.String(), Type.Unknown()), { minItems: 1, maxItems: 200 }),
      title: Type.Optional(Type.String({ maxLength: 80 })),
      reset: Type.Optional(Type.Boolean({ description: "Clear the board before applying ops." })),
    }),
    execute: async (toolCallId, args, signal) => {
      const input = args as { ops?: unknown; title?: string; reset?: boolean };
      if (!Array.isArray(input.ops) || input.ops.length === 0) {
        throw new Error("ops must be a non-empty array");
      }
      if (input.reset) {
        boards.delete(boardKey);
      }
      // The scene validates every operation and applies all of them or none.
      const scene = boardFor(boardKey).apply(input.ops as SceneOp[]);
      return await showWidget.execute(
        toolCallId,
        { title: input.title?.trim() || "Whiteboard", widget_code: renderBoardFragment(scene) },
        signal,
      );
    },
  };
}
