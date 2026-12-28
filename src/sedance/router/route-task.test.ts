import { describe, expect, it } from "vitest";
import { parseRoute, planRoute, runRoute } from "./route-task.js";

const reply = JSON.stringify({
  steps: [
    { id: "s1", surface: "browser", goal: "research" },
    { id: "s2", surface: "whiteboard", goal: "chart it", dependsOn: ["s1"] },
  ],
});

describe("task router", () => {
  it("rejects bad routes", () => {
    expect(parseRoute('{"steps":[{"id":"a","surface":"app","goal":"g"}]}')).toMatch(
      /name its application/,
    );
    expect(parseRoute('{"steps":[{"id":"a","surface":"tv","goal":"g"}]}')).toMatch(
      /unknown surface/,
    );
  });

  it("carries context between surfaces", async () => {
    const steps = await planRoute("x", async () => reply);
    const run = await runRoute(steps, {
      browser: async () => ({ ok: true, summary: "facts" }),
      whiteboard: async (_step, context) => ({
        ok: true,
        summary: `drew ${context.get("s1")?.summary}`,
      }),
    });
    expect(run.ok).toBe(true);
    expect(run.results.get("s2")?.summary).toBe("drew facts");
  });

  it("stops instead of faking a missing surface", async () => {
    const run = await runRoute(await planRoute("x", async () => reply), {
      whiteboard: async () => ({ ok: true, summary: "no" }),
    });
    expect(run.ok).toBe(false);
    expect(run.results.size).toBe(1);
  });
});
