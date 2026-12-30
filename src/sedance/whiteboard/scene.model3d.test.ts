import { describe, expect, it } from "vitest";
import { createBoard } from "./scene.js";
import { buildArialModelMediaUrl } from "../../media/arial-model-url.js";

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
  assetPath: "/managed/sedance-arial-models/model.glb",
  rigTaskId: "rig-task-1",
  rigType: "biped",
  animationUrls: [
    { name: "idle", modelUrl: "https://cdn.example.test/idle.glb", assetPath: "/managed/idle.glb" },
    { name: "walk", modelUrl: "https://cdn.example.test/walk.glb", assetPath: "/managed/walk.glb" },
  ],
};

describe("Whiteboard 3D scene items", () => {
  it("accepts authenticated local URLs for archived Arial models and animations", () => {
    const board = createBoard();
    const localModelUrl = buildArialModelMediaUrl("sedance-model---123e4567-e89b-12d3-a456-426614174000.glb");
    const scene = board.apply([{
      op: "add",
      item: {
        ...model,
        modelUrl: localModelUrl,
        animationUrls: [{
          name: "idle",
          modelUrl: buildArialModelMediaUrl("sedance-model---123e4567-e89b-12d3-a456-426614174001.glb"),
        }],
      },
    }]);
    expect(scene.items).toHaveLength(1);
  });


  it("accepts a completed, archived and animated Tripo model", () => {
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

  it("rejects model items without a generation task ID", () => {
    const board = createBoard();
    expect(() => board.apply([{
      op: "add",
      item: { ...model, taskId: "" },
    }])).toThrow(/task ID/);
  });

  it("rejects invalid animation URLs", () => {
    const board = createBoard();
    expect(() => board.apply([{
      op: "add",
      item: {
        ...model,
        animationUrls: [{ name: "bad", modelUrl: "javascript:alert(1)" }],
      },
    }])).toThrow(/HTTPS/);
  });

  it("caps animation variants at five", () => {
    const board = createBoard();
    const animationUrls = Array.from({ length: 6 }, (_, index) => ({
      name: "clip-" + index,
      modelUrl: "https://cdn.example.test/" + index + ".glb",
    }));
    expect(() => board.apply([{
      op: "add",
      item: { ...model, animationUrls },
    }])).toThrow(/at most five/);
  });
});
