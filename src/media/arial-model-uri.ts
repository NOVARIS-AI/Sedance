import { MediaReferenceError, normalizeMediaReferenceSource } from "./inbound-media-uri.js";

/** Parse an opaque reference to a GLB saved in the dedicated Arial media directory. */
export function parseArialModelMediaUri(source: string) {
  const normalizedSource = normalizeMediaReferenceSource(source);
  if (!/^media:\/\//iu.test(normalizedSource)) return null;

  let parsed: URL;
  try {
    parsed = new URL(normalizedSource);
  } catch (error) {
    if (/^media:\/\/arial-models(?:\/|$)/iu.test(normalizedSource)) {
      throw new MediaReferenceError("invalid-path", "Invalid Arial model media URI.", { cause: error });
    }
    return null;
  }
  if (parsed.hostname !== "arial-models") return null;
  if (parsed.username || parsed.password || parsed.port || parsed.search || parsed.hash) {
    throw new MediaReferenceError("invalid-path", "Invalid Arial model media URI.");
  }

  let id: string;
  try {
    id = decodeURIComponent(parsed.pathname.replace(/^\/+/, ""));
  } catch (error) {
    throw new MediaReferenceError("invalid-path", "Invalid Arial model media URI.", { cause: error });
  }
  if (
    !id ||
    id === "." ||
    id === ".." ||
    id.includes("/") ||
    id.includes("\\") ||
    id.includes("\0") ||
    id.length > 255 ||
    id.includes("%") ||
    !/^[\\p{L}\\p{N}._-]+---[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.glb$/iu.test(id)
  ) {
    throw new MediaReferenceError("invalid-path", "Invalid Arial model media URI.");
  }
  return { id, normalizedSource };
}
