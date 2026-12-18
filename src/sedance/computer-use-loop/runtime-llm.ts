import type { LlmComplete } from "./llm-planner.js";

export type RuntimeComplete = (params: {
  messages: { role: "system" | "user"; content: string }[];
  maxTokens?: number;
  temperature?: number;
  purpose?: string;
  signal?: AbortSignal;
}) => Promise<{ text: string }>;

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
