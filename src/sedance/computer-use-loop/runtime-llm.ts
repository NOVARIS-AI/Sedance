import type { LlmRuntime } from "@openclaw/ai";
import type { Model } from "@openclaw/llm-core";
import type { LlmComplete } from "./llm-planner.js";

export type RuntimeComplete = (params: {
  messages: { role: "system" | "user"; content: string }[];
  maxTokens?: number;
  temperature?: number;
  purpose?: string;
  signal?: AbortSignal;
}) => Promise<{ text: string }>;

export function createRuntimeComplete(runtime: LlmRuntime, model: Model): RuntimeComplete {
  return async ({ messages, maxTokens, temperature, purpose, signal }) => {
    const systemPrompt = messages.find((message) => message.role === "system")?.content;
    const userContent = messages
      .filter((message) => message.role === "user")
      .map((message) => message.content)
      .join("\n");
    const response = await runtime.completeSimple(
      model,
      {
        ...(systemPrompt ? { systemPrompt } : {}),
        messages: [{ role: "user", content: userContent, timestamp: Date.now() }],
      },
      {
        maxTokens,
        temperature,
        signal,
        ...(purpose ? { metadata: { purpose } } : {}),
      },
    );
    if (response.stopReason === "error" || response.stopReason === "aborted") {
      throw new Error(response.errorMessage ?? "Computer planner completion did not finish");
    }
    return {
      text: response.content
        .filter((part) => part.type === "text")
        .map((part) => part.text)
        .join(""),
    };
  };
}

export function bindRuntimeLlm(complete: RuntimeComplete, signal?: AbortSignal): LlmComplete {
  return async ({ system, user }) => {
    const result = await complete({
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      maxTokens: 600,
      temperature: 0,
      purpose: "sedance-computer-planner",
      signal,
    });
    return result.text;
  };
}
