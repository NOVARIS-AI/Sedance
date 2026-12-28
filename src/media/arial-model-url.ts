import { parseArialModelMediaUri } from "./arial-model-uri.js";

const ASSISTANT_MEDIA_PATH = "/__openclaw__/assistant-media";

/** Build a same-origin, authenticated Control UI URL for a persisted Arial GLB. */
export function buildArialModelMediaUrl(assetId: string): string {
  const parsed = parseArialModelMediaUri("media://arial-models/" + encodeURIComponent(assetId));
  if (!parsed) throw new Error("Invalid Arial media asset ID.");
  const query = new URLSearchParams({ source: parsed.normalizedSource });
  return ASSISTANT_MEDIA_PATH + "?" + query.toString();
}

/** Only accept the exact same-origin assistant-media route and an opaque Arial asset URI. */
export function isArialModelMediaUrl(value: string): boolean {
  try {
    const url = new URL(value, "https://sedance.invalid");
    if (url.origin !== "https://sedance.invalid" || url.pathname !== ASSISTANT_MEDIA_PATH) return false;
    if ([...url.searchParams.keys()].some((key) => key !== "source")) return false;
    const sources = url.searchParams.getAll("source");
    if (sources.length !== 1) return false;
    return parseArialModelMediaUri(sources[0]!) !== null;
  } catch {
    return false;
  }
}
