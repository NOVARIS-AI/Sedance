import { describe, expect, it, vi } from "vitest";
import { generateTripoTextModel } from "./tripo-provider.js";

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify({ code: 0, data }), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("Tripo provider", () => {
  it("creates a text-to-3D task and returns its completed GLB URL", async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(json({ task_id: "task-123" }))
      .mockResolvedValueOnce(json({
        task_id: "task-123",
        status: "success",
        output: { model_url: "https://cdn.example.test/model.glb?sig=abc" },
      }));
    const result = await generateTripoTextModel({
      prompt: "A friendly small robot with a blue ceramic shell",
      apiKey: "test-key",
      fetchImpl: fetchImpl as unknown as typeof fetch,
      pollIntervalMs: 0,
    });
    expect(result).toEqual({
      provider: "tripo",
      taskId: "task-123",
      modelUrl: "https://cdn.example.test/model.glb?sig=abc",
    });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(fetchImpl.mock.calls[0]?.[1]?.headers).toMatchObject({
      Authorization: "Bearer test-key",
    });
    expect(JSON.parse(String(fetchImpl.mock.calls[0]?.[1]?.body))).toMatchObject({
      prompt: "A friendly small robot with a blue ceramic shell",
      texture: true,
      pbr: true,
    });
  });

  it("fails clearly when no server-side API key is configured", async () => {
    await expect(generateTripoTextModel({
      prompt: "A robot",
      apiKey: "",
      fetchImpl: vi.fn() as unknown as typeof fetch,
    })).rejects.toThrow(/TRIPO_API_KEY/);
  });

  it("rejects non-HTTPS model URLs", async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(json({ task_id: "task-123" }))
      .mockResolvedValueOnce(json({
        task_id: "task-123",
        status: "success",
        output: { model_url: "http://example.test/model.glb" },
      }));
    await expect(generateTripoTextModel({
      prompt: "A robot",
      apiKey: "test-key",
      fetchImpl: fetchImpl as unknown as typeof fetch,
      pollIntervalMs: 0,
    })).rejects.toThrow(/not safe to preview/);
  });

  it("surfaces provider failure states", async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(json({ task_id: "task-123" }))
      .mockResolvedValueOnce(json({
        task_id: "task-123",
        status: "failed",
        message: "Generation failed",
      }));
    await expect(generateTripoTextModel({
      prompt: "A robot",
      apiKey: "test-key",
      fetchImpl: fetchImpl as unknown as typeof fetch,
      pollIntervalMs: 0,
    })).rejects.toThrow("Generation failed");
  });
});
