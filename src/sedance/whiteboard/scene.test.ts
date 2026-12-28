import { describe, expect, it } from "vitest";
import { renderBoardPage } from "./page.js";
import { createBoard } from "./scene.js";

const box = (id: string) => ({ id, kind: "rect" as const, x: 0, y: 0, width: 100, height: 50 });

describe("whiteboard", () => {
  it("adds, connects, removes with arrows, and undoes", () => {
    const board = createBoard();
    board.apply([
      { op: "add", item: box("a") },
      { op: "add", item: box("b") },
      { op: "add", item: { id: "ab", kind: "arrow", from: "a", to: "b" } },
    ]);
    expect(board.apply([{ op: "remove", id: "a" }]).items.map((i) => i.id)).toEqual(["b"]);
    expect(board.undo().items).toHaveLength(3);
  });

  it("leaves the board unchanged when any op is invalid", () => {
    const board = createBoard();
    expect(() =>
      board.apply([
        { op: "add", item: box("a") },
        { op: "add", item: { id: "x", kind: "arrow", from: "a", to: "missing" } },
      ]),
    ).toThrow(/connect two shapes/);
    expect(board.scene.items).toEqual([]);
  });

  it("cannot be broken out of by a label", () => {
    const html = renderBoardPage({ items: [{ ...box("a"), label: "</script><img onerror=1>" }] });
    expect(html).not.toContain("</script><img");
  });
});
