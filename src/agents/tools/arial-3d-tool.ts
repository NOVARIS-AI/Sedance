import { randomUUID } from "node:crypto";
import path from "node:path";
import { Type } from "typebox";
import {
  generateTripoImageModel,
  generateTripoMultiviewModel,
  generateTripoTextModel,
  rigAndAnimateTripoModel,
  type TripoImageInput,
  type TripoModelResult,
} from "../../sedance/arial/tripo-provider.js";
import { renderBoardFragment } from "../../sedance/whiteboard/page.js";
import { buildArialModelMediaUrl } from "../../media/arial-model-url.js";
import { addGeneratedModelToWhiteboard } from "./whiteboard-tool.js";
import {
  loadMediaToolReferences,
  resolveMediaToolSandboxConfig,
  type MediaToolSandbox,
} from "./media-tool-shared.js";
import type { AnyAgentTool } from "./common.js";

const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
type LoadedImage = TripoImageInput;

export function createArial3DTool(options: {
  showWidget: AnyAgentTool;
  boardKey: string;
  workspaceDir?: string;
  cwd?: string;
  sandbox?: MediaToolSandbox | null;
}): AnyAgentTool {
  const { showWidget, boardKey } = options;
  async function loadImage(reference: string, signal?: AbortSignal): Promise<LoadedImage> {
    const sandboxConfig = resolveMediaToolSandboxConfig(options.sandbox ?? null, true);
    const [loaded] = await loadMediaToolReferences({
      inputs: [reference],
      toolName: "image_generate",
      expectedKind: "image",
      maxBytes: MAX_IMAGE_BYTES,
      workspaceDir: options.workspaceDir ?? process.cwd(),
      cwd: options.cwd ?? process.cwd(),
      sandbox: sandboxConfig,
      signal,
      mapMedia: (media) => ({
        buffer: media.buffer,
        mimeType:
          ("contentType" in media && media.contentType) ||
          ("mimeType" in media && media.mimeType) ||
          "image/png",
        ...("fileName" in media && media.fileName ? { fileName: media.fileName } : {}),
      }),
    });
    if (!loaded) throw new Error("Could not load the Arial reference image.");
    return loaded.source;
  }
  return {
    label: "Arial 3D Generator",
    name: "arial_generate_3d",
    description:
      "Create real 3D GLB models from text, a reference image, or front/left/back/right reference views. " +
      "Optionally rig compatible characters and create up to five animation variants. " +
      "Images are read through Sedance's permitted media access, uploaded to Tripo, and generated GLBs are archived in Sedance's Arial asset library.",
    parameters: Type.Object({
      mode: Type.Optional(Type.String({
        enum: ["text", "image", "multiview", "rig-animate"],
        description: "Choose text, one image, multiple named views, or rig-animate an earlier task.",
      })),
      prompt: Type.Optional(Type.String({ maxLength: 2000 })),
      image: Type.Optional(Type.String({ description: "Permitted image path, media reference, data URL, or HTTPS URL." })),
      front: Type.Optional(Type.String({ description: "Front reference image (required for multiview)." })),
      left: Type.Optional(Type.String({ description: "Left reference image." })),
      back: Type.Optional(Type.String({ description: "Back reference image." })),
      right: Type.Optional(Type.String({ description: "Right reference image." })),
      sourceTaskId: Type.Optional(Type.String({ maxLength: 256, description: "Completed Tripo task ID for mode=rig-animate." })),
      label: Type.Optional(Type.String({ maxLength: 80 })),
      rig: Type.Optional(Type.Boolean({ description: "Run rig-check, create a skeleton, and generate animation variants after model generation." })),
      animations: Type.Optional(Type.Array(Type.String(), { maxItems: 5 })),
    }),
    executionMode: "sequential",
    execute: async (toolCallId, rawArgs, signal) => {
      // SAFETY: The tool schema above validates every field before this typed dispatch.
      const args = rawArgs as {
        mode?: "text" | "image" | "multiview" | "rig-animate";
        prompt?: string;
        image?: string;
        front?: string;
        left?: string;
        back?: string;
        right?: string;
        sourceTaskId?: string;
        label?: string;
        rig?: boolean;
        animations?: string[];
      };
      const mode = args.mode ?? "text";
      const prompt = args.prompt?.trim() ?? "";
      let generated: TripoModelResult;
      if (mode === "rig-animate") {
        if (!args.sourceTaskId?.trim()) throw new Error("rig-animate mode requires sourceTaskId from an earlier Arial generation.");
        const rigged = await rigAndAnimateTripoModel({
          taskId: args.sourceTaskId.trim(),
          animations: args.animations?.length ? args.animations : ["idle", "walk"],
          ...(signal ? { signal } : {}),
        });
        generated = {
          provider: "tripo",
          taskId: args.sourceTaskId.trim(),
          modelUrl: rigged.modelUrl,
          ...(rigged.assetPath ? { assetPath: rigged.assetPath } : {}),
          ...(rigged.rigTaskId ? { rigTaskId: rigged.rigTaskId } : {}),
          ...(rigged.rigType ? { rigType: rigged.rigType } : {}),
          ...(rigged.animations?.length ? { animations: rigged.animations } : {}),
        };
      } else if (mode === "image" || args.image) {
        if (!args.image) throw new Error("Image mode requires an image reference.");
        generated = await generateTripoImageModel({
          image: await loadImage(args.image, signal),
          ...(prompt ? { prompt } : {}),
          ...(signal ? { signal } : {}),
        });
      } else if (mode === "multiview" || args.front || args.left || args.back || args.right) {
        const viewRefs = { front: args.front, left: args.left, back: args.back, right: args.right };
        const viewCount = Object.values(viewRefs).filter(Boolean).length;
        if (!args.front || viewCount < 2 || viewCount > 4) {
          throw new Error("Multi-view requires a front image and at least one of left, back or right (up to four total).");
        }
        generated = await generateTripoMultiviewModel({
          views: {
            front: await loadImage(args.front, signal),
            ...(args.left ? { left: await loadImage(args.left, signal) } : {}),
            ...(args.back ? { back: await loadImage(args.back, signal) } : {}),
            ...(args.right ? { right: await loadImage(args.right, signal) } : {}),
          },
          ...(prompt ? { prompt } : {}),
          ...(signal ? { signal } : {}),
        });
      } else {
        if (!prompt) throw new Error("Text mode requires a prompt.");
        generated = await generateTripoTextModel({ prompt, ...(signal ? { signal } : {}) });
      }
      if (args.rig && mode !== "rig-animate") {
        const rigged = await rigAndAnimateTripoModel({
          taskId: generated.taskId,
          animations: args.animations?.length ? args.animations : ["idle", "walk"],
          ...(signal ? { signal } : {}),
        });
        generated = {
          ...generated,
          modelUrl: rigged.modelUrl,
          ...(rigged.assetPath ? { assetPath: rigged.assetPath } : {}),
          ...(rigged.rigTaskId ? { rigTaskId: rigged.rigTaskId } : {}),
          ...(rigged.rigType ? { rigType: rigged.rigType } : {}),
          ...(rigged.animations?.length ? { animations: rigged.animations } : {}),
        };
      }
      const scene = addGeneratedModelToWhiteboard(boardKey, {
        id: randomUUID(),
        kind: "model3d",
        x: 32,
        y: 32,
        width: 420,
        height: 360,
        label: args.label?.trim() || prompt.slice(0, 72) || "Arial 3D model",
        modelUrl: generated.assetPath
          ? buildArialModelMediaUrl(path.basename(generated.assetPath))
          : generated.modelUrl,
        provider: generated.provider,
        taskId: generated.taskId,
        ...(generated.assetPath ? { assetPath: generated.assetPath } : {}),
        ...(generated.rigTaskId ? { rigTaskId: generated.rigTaskId } : {}),
        ...(generated.rigType ? { rigType: generated.rigType } : {}),
        ...(generated.animations?.length ? {
          animationUrls: generated.animations.map((animation) => ({
            ...animation,
            modelUrl: animation.assetPath
              ? buildArialModelMediaUrl(path.basename(animation.assetPath))
              : animation.modelUrl,
          })),
        } : {}),
      });
      return await showWidget.execute(
        toolCallId,
        { title: generated.rigTaskId ? "Arial · Rigged & animated 3D model" : "Arial · 3D model", widget_code: renderBoardFragment(scene) },
        signal,
      );
    },
  };
}
