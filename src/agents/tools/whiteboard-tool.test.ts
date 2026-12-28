import { describe, expect, it } from "vitest";
import { createWhiteboardTool } from "./whiteboard-tool.js";

const box = (id: string) => ({ id, kind: "rect", x: 0, y: 0, width: 100, height: 50, label: id });

function setup(boardKey: string) {
  const shown: string[] = [];
  const tool = createWhiteboardTool({
    boardKey,
    showWidget: {
      execute: async (_id: string, args: unknown) => {
        shown.push((args as { widget_code: string }).widget_code);
        return { content: [], details: {} };
      },
    } as never,
  });
  return { tool, shown };
}

describe("whiteboard tool", () => {
  it("keeps the board between calls and clears it on reset", async () => {
    const { tool, shown } = setup("keep");
    await tool.execute("1", { ops: [{ op: "add", item: box("first") }] });
    await tool.execute("2", { ops: [{ op: "add", item: box("second") }] });
    expect(shown[1]).toContain('"id":"first"');
    expect(shown[1]).toContain('"id":"second"');
    await tool.execute("3", { reset: true, ops: [{ op: "add", item: box("third") }] });
    expect(shown[2]).not.toContain('"id":"first"');
  });

  it("rejects malformed operations without drawing", async () => {
    const { tool, shown } = setup("bad");
    await expect(tool.execute("1", { ops: [{ op: "explode", id: "a" }] })).rejects.toThrow(
      /add, update or remove/,
    );
    await expect(
      tool.execute("2", { ops: [{ op: "add", item: { ...box("c"), kind: "bars", data: [] } }] }),
    ).rejects.toThrow(/bars need/);
    expect(shown).toEqual([]);
  });
});
