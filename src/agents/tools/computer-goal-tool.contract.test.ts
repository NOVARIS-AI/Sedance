import { describe, expect, it } from "vitest";
import { parseComputerActParamsJSON } from "../../plugins/computer-use-contract.js";
import { createCuaAdapters } from "../../sedance/computer-use-loop/index.js";
import type { ComputerAction } from "../../sedance/computer-use-loop/index.js";
import { buildComputerActParams } from "./computer-tool-request.js";
import type { ComputerToolAction } from "./computer-tool-shared.js";

// The adapter's output must survive the real computer tool's request builder and wire schema.
describe("computer_goal adapter contract", () => {
  const observed = {
    result: {
      ok: true,
      observation: {
        kind: "window",
        observationId: "obs-1",
        elements: [
          {
            elementRef: "e1",
            role: "button",
            label: "Go",
            bounds: { x: 1, y: 2, width: 3, height: 4 },
          },
        ],
      },
    },
  };

  it("reads elements and observationId from the tool's nested details", async () => {
    const { perceiver } = createCuaAdapters({ act: async () => observed, windowRef: "w1" });
    const observation = await perceiver.observe();
    expect(observation.id).toBe("obs-1");
    expect(observation.elements[0]).toMatchObject({ ref: "e1", label: "Go", bounds: { width: 3 } });
  });

  const actions: ComputerAction[] = [
    { kind: "click", ref: "e1" },
    { kind: "type", text: "hi", ref: "e1" },
    { kind: "key", keys: "Return" },
    { kind: "scroll", direction: "down", ref: "e1" },
  ];

  it.each(actions)("sends a schema-valid request for $kind", async (action) => {
    const sent: Record<string, unknown>[] = [];
    const { perceiver, executor } = createCuaAdapters({
      act: async (params) => {
        sent.push(params);
        return observed;
      },
      windowRef: "w1",
    });
    const observation = await perceiver.observe();
    expect(await executor.execute(action, observation)).toEqual({ ok: true });
    const input = sent[1]!;
    const wire = buildComputerActParams({
      action: input.action as ComputerToolAction,
      input,
      executionId: "x",
      refWidth: 1280,
    });
    expect(() => parseComputerActParamsJSON(JSON.stringify(wire))).not.toThrow();
    expect(wire).toMatchObject({ observationId: "obs-1", windowRef: "w1" });
  });

  it("reports a failed action instead of treating it as done", async () => {
    const { executor } = createCuaAdapters({
      act: async () => ({ result: { ok: false } }),
      windowRef: "w1",
    });
    const result = await executor.execute({ kind: "click", ref: "e1" }, { id: "o", elements: [] });
    expect(result).toMatchObject({ ok: false });
  });
});
