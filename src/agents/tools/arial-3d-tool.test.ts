import { describe, expect, it } from "vitest";
import { renderBoardFragment } from "../../sedance/whiteboard/page.js";
import { createBoard } from "../../sedance/whiteboard/scene.js";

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
    expect(html).toContain("model-viewer.min.js");
    expect(html).toContain("https://cdn.example.test/robot.glb");
  });
});
