import type { LlmRuntime } from "@openclaw/ai";
import type { Model } from "@openclaw/llm-core";
import { describe, expect, it } from "vitest";
import { bindRuntimeLlm, createRuntimeComplete } from "./runtime-llm.js";

describe("bindRuntimeLlm", () => {
  it("maps system/user prompts to runtime messages and returns text", async () => {
    let seen: unknown;
    const complete = bindRuntimeLlm(async (params) => {
      seen = params.messages;
      return { text: "reply" };
    });
    expect(await complete({ system: "s", user: "u" })).toBe("reply");
    expect(JSON.stringify(seen)).toContain('"role":"system"');
  });
});

describe("createRuntimeComplete", () => {
  it("uses the active model runtime and extracts assistant text", async () => {
    let seen: { context?: unknown; options?: unknown } = {};
    const runtime = {
      completeSimple: async (_model: unknown, context: unknown, options: unknown) => {
        seen = { context, options };
        return {
          content: [{ type: "text", text: "planned action" }],
          stopReason: "stop",
        };
      },
    } as unknown as LlmRuntime;
    const model = {} as Model;
    const complete = createRuntimeComplete(runtime, model);
    const result = await complete({
      messages: [
        { role: "system", content: "planner rules" },
        { role: "user", content: "inspect this screen" },
      ],
      maxTokens: 128,
      temperature: 0,
      purpose: "sedance-computer-planner",
    });

    expect(result.text).toBe("planned action");
    expect(seen.context).toMatchObject({
      systemPrompt: "planner rules",
      messages: [{ role: "user", content: "inspect this screen" }],
    });
    expect(seen.options).toMatchObject({
      maxTokens: 128,
      temperature: 0,
      metadata: { purpose: "sedance-computer-planner" },
    });
  });

  it("surfaces provider errors instead of treating them as a plan", async () => {
    const runtime = {
      completeSimple: async () => ({
        content: [],
        stopReason: "error",
        errorMessage: "provider unavailable",
      }),
    } as unknown as LlmRuntime;
    await expect(createRuntimeComplete(runtime, {} as Model)({
      messages: [{ role: "user", content: "do something" }],
    })).rejects.toThrow("provider unavailable");
  });
});
