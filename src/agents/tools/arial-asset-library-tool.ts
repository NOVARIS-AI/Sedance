import fs from "node:fs/promises";
import path from "node:path";
import { Type } from "typebox";
import { getMediaDir } from "../../media/store-path.js";
import { buildArialModelMediaUrl } from "../../media/arial-model-url.js";
import { textResult } from "./tool-results.js";
import type { AnyAgentTool } from "./common.js";

export function createArialAssetLibraryTool(): AnyAgentTool {
  return {
    label: "Arial Asset Library",
    name: "arial_asset_library",
    description: "List 3D GLB assets that Arial has copied into Sedance's persistent local media library. This does not call Tripo or spend generation credits.",
    parameters: Type.Object({
      limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 50, default: 25 })),
    }),
    execute: async (_toolCallId, rawArgs) => {
      // SAFETY: TypeBox validates the optional numeric limit before dispatch.
      const args = rawArgs as { limit?: number };
      const limit = Math.min(50, Math.max(1, Math.trunc(args.limit ?? 25)));
      const directory = path.join(getMediaDir(), "arial-models");
      const entries = await fs.readdir(directory, { withFileTypes: true }).catch((error: unknown) => {
        if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return [];
        throw error;
      });
      const assets = await Promise.all(entries
        .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith(".glb"))
        .map(async (entry) => {
          const absolutePath = path.join(directory, entry.name);
          const stat = await fs.stat(absolutePath);
          return {
            id: entry.name,
            path: absolutePath,
            url: buildArialModelMediaUrl(entry.name),
            sizeBytes: stat.size,
            updatedAt: stat.mtime.toISOString(),
          };
        }));
      assets.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      const result = assets.slice(0, limit);
      return textResult(
        result.length
          ? "Arial's saved 3D assets:\n" + result.map((asset) => `- ${asset.id} · ${(asset.sizeBytes / (1024 * 1024)).toFixed(2)} MB · ${asset.url}`).join("\n")
          : "Arial's saved 3D asset library is empty.",
        { assets: result, total: assets.length },
      );
    },
  };
}
