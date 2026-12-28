import { describe, expect, it, vi } from "vitest";
import {
  generateArialImage,
  generateArialMultiview,
  rigAndAnimateArial,
  uploadArialReference,
} from "./advanced-workflows.js";

const ok = (data: unknown) => new Response(JSON.stringify({ code: 0, data }), {
  status: 200, headers: { "content-type": "application/json" },
});

describe("Arial advanced Tripo workflows", () => {
  it("uploads an image and returns the provider file token", async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(ok({ file_token: "file-ref-1" }));
    const token = await uploadArialReference({
      bytes: new Uint8Array([1, 2, 3]),
      mimeType: "image/png",
      filename: "front.png",
      apiKey: "test",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(token).toBe("file-ref-1");
    expect(fetchImpl.mock.calls[0]?.[0]).toContain("/files");
    expect(fetchImpl.mock.calls[0]?.[1]?.body).toBeInstanceOf(FormData);
  });

  it("generates a model from one image reference", async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(ok({ task_id: "image-task" }))
      .mockResolvedValueOnce(ok({ status: "success", output: { model_url: "https://cdn.tripo3d.ai/model.glb" } }));
    const result = await generateArialImage({
      image: { url: "https://images.example.test/front.png" },
      apiKey: "test",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(result.taskId).toBe("image-task");
    expect(JSON.parse(String(fetchImpl.mock.calls[0]?.[1]?.body))).toMatchObject({
      input: "https://images.example.test/front.png",
      texture: true,
      pbr: true,
    });
  });

  it("requires a front view and another angle for multi-view", async () => {
    await expect(generateArialMultiview({
      views: { front: { url: "https://images.example.test/front.png" } },
      apiKey: "test",
      fetchImpl: vi.fn() as unknown as typeof fetch,
    })).rejects.toThrow(/front image and at least one other angle/);
  });

  it("submits view-key inputs for multi-view generation", async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(ok({ task_id: "multi-task" }))
      .mockResolvedValueOnce(ok({ status: "success", output: { model_url: "https://cdn.tripo3d.ai/multi.glb" } }));
    await generateArialMultiview({
      views: {
        front: { fileToken: "front-token" },
        right: { url: "https://images.example.test/right.png" },
      },
      apiKey: "test",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(JSON.parse(String(fetchImpl.mock.calls[0]?.[1]?.body))).toMatchObject({
      inputs: [{ front: "front-token" }, { right: "https://images.example.test/right.png" }],
    });
  });

  it("checks riggability, rigs, and retargets an allowed animation", async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(ok({ task_id: "check-task" }))
      .mockResolvedValueOnce(ok({ status: "success", output: { riggable: true, rig_type: "biped" } }))
      .mockResolvedValueOnce(ok({ task_id: "rig-task" }))
      .mockResolvedValueOnce(ok({ status: "success", output: { model_url: "https://cdn.tripo3d.ai/rigged.glb" } }))
      .mockResolvedValueOnce(ok({ task_id: "animation-task" }))
      .mockResolvedValueOnce(ok({ status: "success", output: { model_url: "https://cdn.tripo3d.ai/animated.glb" } }));
    const result = await rigAndAnimateArial({
      taskId: "original-task",
      animation: "preset:idle",
      apiKey: "test",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(result.rigged).toBe(true);
    expect(result.animation).toBe("preset:idle");
    expect(result.modelUrl).toBe("https://cdn.tripo3d.ai/animated.glb");
    expect(fetchImpl).toHaveBeenCalledTimes(6);
    expect(JSON.parse(String(fetchImpl.mock.calls[4]?.[1]?.body))).toMatchObject({
      input: "rig-task",
      animation: "preset:idle",
      out_format: "glb",
    });
  });
});
