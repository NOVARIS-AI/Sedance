import { describe, expect, it } from "vitest";
import { bindRuntimeLlm } from "./runtime-llm.js";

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
