import { describe, expect, it } from "vitest";
import { createBoard } from "./scene.js";

const model = {
  id: "generated-1",
  kind: "model3d" as const,
  x: 10,
  y: 20,
  width: 400,
  height: 320,
  label: "Generated model",
  modelUrl: "https://cdn.example.test/model.glb",
  provider: "tripo" as const,
  taskId: "task-1",
};

describe("Whiteboard 3D scene items", () => {
  it("accepts a completed HTTPS Tripo model", () => {
    const board = createBoard();
    expect(board.apply([{ op: "add", item: model }]).items).toHaveLength(1);
  });

  it("rejects non-HTTPS model URLs", () => {
    const board = createBoard();
    expect(() => board.apply([{
      op: "add",
      item: { ...model, modelUrl: "http://example.test/model.glb" },
    }])).toThrow(/HTTPS/);
  });

  it("retains a saved asset path and animation metadata", () => {
    const board = createBoard();
    const saved = board.apply([{ op: "add", item: model }]).items[0];
    expect(saved).toMatchObject({ assetPath: model.assetPath, animation: "preset:idle" });
  });

  it("rejects unsafe saved asset paths", () => {
    const board = createBoard();
    expect(() => board.apply([{
      op: "add",
      item: { ...model, assetPath: "../outside.glb" },
    }])).toThrow(/absolute local path/);
  });

  it("rejects model items without a generation task ID", () => {
    const board = createBoard();
    expect(() => board.apply([{
      op: "add",
      item: { ...model, taskId: "" },
    }])).toThrow(/task ID/);
  });
});
