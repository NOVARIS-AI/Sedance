import { beforeEach, describe, expect, it, vi } from "vitest";

const saveMediaBuffer = vi.fn(async () => ({
  id: "saved-glb-id",
  path: "/var/lib/sedance/media/arial-models/saved-glb-id.glb",
  size: 8,
  contentType: "model/gltf-binary",
}));
vi.mock("../../media/store.js", () => ({ saveMediaBuffer }));

import { persistArialGlb } from "./advanced-workflows.js";

describe("Arial durable GLB persistence", () => {
  beforeEach(() => saveMediaBuffer.mockClear());

  it("downloads a Tripo-hosted GLB and saves it into Sedance media storage", async () => {
    const bytes = new Uint8Array([0x67, 0x6c, 0x54, 0x46, 0, 0, 0, 0]);
    const fetchImpl = vi.fn().mockResolvedValueOnce(new Response(bytes, {
      status: 200,
      headers: { "content-type": "model/gltf-binary", "content-length": String(bytes.length) },
    }));
    const saved = await persistArialGlb({
      modelUrl: "https://cdn.tripo3d.ai/assets/model.glb?signature=example",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(saved.path).toContain("arial-models");
    expect(saveMediaBuffer).toHaveBeenCalledWith(
      expect.any(Buffer),
      "model/gltf-binary",
      "arial-models",
      150 * 1024 * 1024,
      "sedance-model.glb",
    );
  });

  it("rejects a non-Tripo download host before fetching", async () => {
    const fetchImpl = vi.fn();
    await expect(persistArialGlb({
      modelUrl: "https://example.test/model.glb",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })).rejects.toThrow(/untrusted host/);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("rejects a non-GLB response", async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(new Response(new Uint8Array([1, 2, 3, 4])));
    await expect(persistArialGlb({
      modelUrl: "https://cdn.tripo3d.ai/assets/model.glb",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })).rejects.toThrow(/valid binary GLB/);
    expect(saveMediaBuffer).not.toHaveBeenCalled();
  });
});
