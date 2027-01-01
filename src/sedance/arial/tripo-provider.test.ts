import { beforeEach, describe, expect, it, vi } from "vitest";
import { saveMediaBuffer } from "../../media/store.js";
import {
  generateTripoImageModel,
  generateTripoMultiviewModel,
  generateTripoTextModel,
  rigAndAnimateTripoModel,
} from "./tripo-provider.js";

// mock-isolation: isolate the media archive so provider tests never write to the real user media store.
vi.mock("../../media/store.js", () => ({
  saveMediaBuffer: vi.fn(async () => ({ path: "/managed/arial-models/model.glb" })),
}));

function json(data: unknown) {
  return new Response(JSON.stringify({ code: 0, data }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}
function glb() {
  return new Response(new Uint8Array([0x67, 0x6c, 0x54, 0x46]), {
    status: 200,
    headers: { "content-type": "model/gltf-binary", "content-length": "4" },
  });
}
function completed(taskId: string, output: Record<string, unknown> = {}) {
  return json({ task_id: taskId, status: "success", output });
}

describe("Tripo provider", () => {
  beforeEach(() => vi.clearAllMocks());

  it("creates a text model, archives the GLB and returns a managed asset path", async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(json({ task_id: "task-text" }))
      .mockResolvedValueOnce(completed("task-text", { model_url: "https://cdn.tripo3d.ai/model.glb?sig=abc" }))
      .mockResolvedValueOnce(glb());
    const result = await generateTripoTextModel({
      prompt: "A friendly small robot with a blue ceramic shell",
      apiKey: "test-key",
      fetchImpl: fetchImpl as unknown as typeof fetch,
      pollIntervalMs: 0,
    });
    expect(result).toMatchObject({
      provider: "tripo",
      taskId: "task-text",
      modelUrl: "https://cdn.tripo3d.ai/model.glb?sig=abc",
      assetPath: "/managed/arial-models/model.glb",
    });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(fetchImpl.mock.calls[0]?.[1]?.headers).toMatchObject({ Authorization: "Bearer test-key" });
    expect(JSON.parse(String(fetchImpl.mock.calls[0]?.[1]?.body))).toMatchObject({
      prompt: "A friendly small robot with a blue ceramic shell",
      texture: true,
      pbr: true,
    });
    expect(saveMediaBuffer).toHaveBeenCalledWith(
      expect.any(Buffer), "model/gltf-binary", "arial-models",
      80 * 1024 * 1024, "sedance-model.glb",
    );
  });

  it("fails clearly when no server-side API key is configured", async () => {
    await expect(generateTripoTextModel({
      prompt: "A robot",
      apiKey: "",
      fetchImpl: vi.fn() as unknown as typeof fetch,
    })).rejects.toThrow(/TRIPO_API_KEY/);
  });

  it("rejects non-HTTPS generated model URLs before archiving", async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(json({ task_id: "task-bad" }))
      .mockResolvedValueOnce(completed("task-bad", { model_url: "http://example.test/model.glb" }));
    await expect(generateTripoTextModel({
      prompt: "A robot",
      apiKey: "test-key",
      fetchImpl: fetchImpl as unknown as typeof fetch,
      pollIntervalMs: 0,
    })).rejects.toThrow(/HTTPS URL/);
    expect(saveMediaBuffer).not.toHaveBeenCalled();
  });

  it("surfaces provider failure states", async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(json({ task_id: "task-failed" }))
      .mockResolvedValueOnce(json({ task_id: "task-failed", status: "failed", message: "Generation failed" }));
    await expect(generateTripoTextModel({
      prompt: "A robot",
      apiKey: "test-key",
      fetchImpl: fetchImpl as unknown as typeof fetch,
      pollIntervalMs: 0,
    })).rejects.toThrow("Generation failed");
  });

  it("uploads a reference image before starting image-to-3D", async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(json({ file_token: "file-image-1" }))
      .mockResolvedValueOnce(json({ task_id: "task-image" }))
      .mockResolvedValueOnce(completed("task-image", { model_url: "https://cdn.tripo3d.ai/image-model.glb" }))
      .mockResolvedValueOnce(glb());
    const result = await generateTripoImageModel({
      image: { buffer: Buffer.from([1, 2, 3]), mimeType: "image/png", fileName: "front.png" },
      apiKey: "test-key",
      fetchImpl: fetchImpl as unknown as typeof fetch,
      pollIntervalMs: 0,
    });
    expect(result.taskId).toBe("task-image");
    expect(fetchImpl).toHaveBeenCalledTimes(4);
    expect(String(fetchImpl.mock.calls[1]?.[0])).toContain("/generation/image-to-model");
    expect(JSON.parse(String(fetchImpl.mock.calls[1]?.[1]?.body))).toMatchObject({ input: "file-image-1" });
    expect(String(fetchImpl.mock.calls[0]?.[0])).toContain("/files");
  });

  it("uploads front and left views and submits one multiview task", async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(json({ file_token: "front-token" }))
      .mockResolvedValueOnce(json({ file_token: "left-token" }))
      .mockResolvedValueOnce(json({ task_id: "task-multi" }))
      .mockResolvedValueOnce(completed("task-multi", { model_url: "https://cdn.tripo3d.ai/multi.glb" }))
      .mockResolvedValueOnce(glb());
    const result = await generateTripoMultiviewModel({
      views: {
        front: { buffer: Buffer.from([1]), mimeType: "image/png" },
        left: { buffer: Buffer.from([2]), mimeType: "image/jpeg" },
      },
      apiKey: "test-key",
      fetchImpl: fetchImpl as unknown as typeof fetch,
      pollIntervalMs: 0,
    });
    expect(result.taskId).toBe("task-multi");
    const body = JSON.parse(String(fetchImpl.mock.calls[2]?.[1]?.body));
    expect(body.inputs).toEqual([{ front: "front-token" }, { left: "left-token" }]);
  });

  it("checks riggability, rigs a biped and retargets multiple animation clips", async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(json({ task_id: "check-task" }))
      .mockResolvedValueOnce(completed("check-task", { riggable: true, rig_type: "biped" }))
      .mockResolvedValueOnce(json({ task_id: "rig-task" }))
      .mockResolvedValueOnce(completed("rig-task", { model_url: "https://cdn.tripo3d.ai/rigged.glb" }))
      .mockResolvedValueOnce(glb())
      .mockResolvedValueOnce(json({ task_id: "animation-task" }))
      .mockResolvedValueOnce(completed("animation-task", {
        model_urls: ["https://cdn.tripo3d.ai/idle.glb", "https://cdn.tripo3d.ai/walk.glb"],
      }))
      .mockResolvedValueOnce(glb())
      .mockResolvedValueOnce(glb());
    const result = await rigAndAnimateTripoModel({
      taskId: "source-task",
      animations: ["idle", "walk"],
      apiKey: "test-key",
      fetchImpl: fetchImpl as unknown as typeof fetch,
      pollIntervalMs: 0,
    });
    expect(result).toMatchObject({
      rigTaskId: "rig-task",
      rigType: "biped",
      animations: [
        { name: "idle", modelUrl: "https://cdn.tripo3d.ai/idle.glb" },
        { name: "walk", modelUrl: "https://cdn.tripo3d.ai/walk.glb" },
      ],
    });
    expect(JSON.parse(String(fetchImpl.mock.calls[2]?.[1]?.body))).toMatchObject({
      input: "source-task", model: "v3.0-20260909", rig_type: "biped",
    });
    expect(JSON.parse(String(fetchImpl.mock.calls[5]?.[1]?.body))).toMatchObject({
      input: "rig-task", animations: ["preset:idle", "preset:walk"],
    });
  });

  it("rejects unsupported rig animation names before creating the retarget task", async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(json({ task_id: "check-task" }))
      .mockResolvedValueOnce(completed("check-task", { riggable: true, rig_type: "biped" }))
      .mockResolvedValueOnce(json({ task_id: "rig-task" }))
      .mockResolvedValueOnce(completed("rig-task", { model_url: "https://cdn.tripo3d.ai/rigged.glb" }))
      .mockResolvedValueOnce(glb());
    await expect(rigAndAnimateTripoModel({
      taskId: "source-task",
      animations: ["moonwalk-not-in-catalog"],
      apiKey: "test-key",
      fetchImpl: fetchImpl as unknown as typeof fetch,
      pollIntervalMs: 0,
    })).rejects.toThrow(/not supported for rig type/);
    expect(fetchImpl).toHaveBeenCalledTimes(5);
  });
});
