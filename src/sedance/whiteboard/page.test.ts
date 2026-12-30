import { describe, expect, it } from "vitest";
import { renderBoardFragment } from "./page.js";
import { createBoard } from "./scene.js";

describe("Arial 3D Whiteboard integration", () => {
  it("renders an imported GLB model as an interactive model-viewer", () => {
    const board = createBoard();
    const scene = board.apply([{
      op: "add",
      item: {
        id: "model-1",
        kind: "model3d",
        x: 20,
        y: 30,
        width: 400,
        height: 320,
        label: "Generated robot",
        modelUrl: "https://cdn.example.test/robot.glb",
        provider: "tripo",
        taskId: "task-1",
      },
    }]);
    const html = renderBoardFragment(scene);
    expect(html).toContain("model-viewer");
    expect(html).toContain("camera-controls");
    expect(html).toContain("/vendor/model-viewer-4.0.0.min.js");
    expect(html).toContain("model-viewer.min.js");
    expect(html).toContain("https://cdn.example.test/robot.glb");
  });

  it("renders an animation selector for rigged character variants", () => {
    const board = createBoard();
    const scene = board.apply([{
      op: "add",
      item: {
        id: "avatar-1",
        kind: "model3d",
        x: 20,
        y: 30,
        width: 400,
        height: 320,
        label: "Sedance character",
        modelUrl: "https://cdn.example.test/rigged.glb",
        provider: "tripo",
        taskId: "task-2",
        rigTaskId: "rig-2",
        rigType: "biped",
        animationUrls: [
          { name: "idle", modelUrl: "https://cdn.example.test/idle.glb" },
          { name: "walk", modelUrl: "https://cdn.example.test/walk.glb" },
        ],
      },
    }]);
    const html = renderBoardFragment(scene);
    expect(html).toContain("Character animation");
    expect(html).toContain("autoplay");
    expect(html).toContain("idle");
    expect(html).toContain("walk");
  });
});
