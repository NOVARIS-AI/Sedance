import { describe, expect, it } from "vitest";
import { buildArialModelMediaUrl, isArialModelMediaUrl } from "./arial-model-url.js";

const validId = "arial-model---123e4567-e89b-12d3-a456-426614174000.glb";

describe("Arial model media URLs", () => {
  it("builds an authenticated assistant-media URL for a persisted Arial asset", () => {
    const url = buildArialModelMediaUrl(validId);
    expect(url).toContain("/__openclaw__/assistant-media?");
    expect(url).toContain("source=media%3A%2F%2Farial-models%2F" + validId);
    expect(isArialModelMediaUrl(url)).toBe(true);
  });

  it.each(["../secret.glb", "nested/model.glb", "legacy-model.glb", "model.glb?token=secret"])(
    "refuses asset IDs that are not canonical store-generated IDs: %s",
    (assetId) => {
      expect(() => buildArialModelMediaUrl(assetId)).toThrow(/Invalid Arial media asset ID/);
    },
  );

  it.each([
    "https://evil.example/model.glb",
    "/__openclaw__/assistant-media?source=media%3A%2F%2Fprivate%2Fsecret",
    "/__openclaw__/assistant-media?source=media%3A%2F%2Farial-models%2F..%252Fsecret---123e4567-e89b-12d3-a456-426614174000.glb",
    "/__openclaw__/assistant-media?source=media%3A%2F%2Farial-models%2Fvalid---123e4567-e89b-12d3-a456-426614174000.glb&other=1",
    "/__openclaw__/assistant-media?source=media%3A%2F%2Farial-models%2Fvalid---123e4567-e89b-12d3-a456-426614174000.glb&source=media%3A%2F%2Farial-models%2Fother---123e4567-e89b-12d3-a456-426614174000.glb",
    "//evil.example/__openclaw__/assistant-media?source=media%3A%2F%2Farial-models%2Fvalid---123e4567-e89b-12d3-a456-426614174000.glb",
  ])("rejects non-canonical or unsafe media URLs: %s", (value) => {
    expect(isArialModelMediaUrl(value)).toBe(false);
  });
});
