import { describe, expect, it } from "vitest";
import { buildArialModelMediaUrl, isArialModelMediaUrl } from "./arial-model-url.js";

describe("Arial model media URLs", () => {
  it("builds an assistant-media URL for an inbound asset ID", () => {
    const url = buildArialModelMediaUrl("arial-model---123e4567-e89b-12d3-a456-426614174000.glb");
    expect(url).toContain("/__openclaw__/assistant-media?");
    expect(url).toContain("source=media%3A%2F%2Farial-models%2Farial-model---123e4567-e89b-12d3-a456-426614174000.glb");
    expect(isArialModelMediaUrl(url)).toBe(true);
  });

  it.each([
    "https://evil.example/model.glb",
    "/__openclaw__/assistant-media?source=media%3A%2F%2Fprivate%2Fsecret",
    "/__openclaw__/assistant-media?source=media%3A%2F%2Finbound%2F..%252Fsecret",
    "/__openclaw__/assistant-media?source=media%3A%2F%2Farial-models%2Fvalid---123e4567-e89b-12d3-a456-426614174000.glb&other=1",
    "/__openclaw__/assistant-media?source=media%3A%2F%2Farial-models%2Fvalid---123e4567-e89b-12d3-a456-426614174000.glb&source=media%3A%2F%2Farial-models%2Fother---123e4567-e89b-12d3-a456-426614174000.glb",
    "//evil.example/__openclaw__/assistant-media?source=media%3A%2F%2Farial-models%2Fvalid---123e4567-e89b-12d3-a456-426614174000.glb",
  ])("rejects non-canonical or unsafe media URLs: %s", (value) => {
    expect(isArialModelMediaUrl(value)).toBe(false);
  });
});
