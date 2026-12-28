import { randomUUID } from "node:crypto";
import { Type } from "typebox";
import {
  generateTripoImageModel,
  generateTripoMultiviewModel,
  generateTripoTextModel,
  rigAndAnimateTripoModel,
  type TripoImageInput,
} from "../../sedance/arial/tripo-provider.js";
import { renderBoardFragment } from "../../sedance/whiteboard/page.js";
import { addGeneratedModelToWhiteboard } from "./whiteboard-tool.js";
import { loadMediaToolReferences } from "./media-tool-shared.js";
import type { AnyAgentTool } from "./common.js";

const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
type LoadedImage = TripoImageInput;

export function createArial3DTool(options: {
  showWidget: AnyAgentTool;
  boardKey: string;
  workspaceDir?: string;
  cwd?: string;
  sandbox?: Parameters<typeof loadMediaToolReferences>[0]["sandbox"];
}): AnyAgentTool {
  const { showWidget, boardKey } = options;
  async function loadImage(reference: string, signal?: AbortSignal): Promise<LoadedImage> {
    const [loaded] = await loadMediaToolReferences({
      inputs: [reference],
      toolName: "image_generate",
      expectedKind: "image",
      maxBytes: MAX_IMAGE_BYTES,
      workspaceDir: options.workspaceDir ?? process.cwd(),
      cwd: options.cwd ?? process.cwd(),
      sandbox: options.sandbox ?? null,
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
      "Use Arial to create real 3D models from text, a reference image, or front/left/back/right reference views. " +
      "Optionally rig compatible characters and create up to five animation variants. Generated GLBs are archived in Sedance managed media storage and previewed on the current Whiteboard.",
    parameters: Type.Object({
      prompt: Type.Optional(Type.String({ minLength: 1, maxLength: 2000 })),
      image: Type.Optional(Type.String({ description: "Image path, media reference, data URL, or HTTPS URL." })),
      front: Type.Optional(Type.String({ description: "Front reference image." })),
      left: Type.Optional(Type.String({ description: "Left reference image." })),
      back: Type.Optional(Type.String({ description: "Back reference image." })),
      right: Type.Optional(Type.String({ description: "Right reference image." })),
      label: Type.Optional(Type.String({ maxLength: 80 })),
      rig: Type.Optional(Type.Boolean({ description: "Check rig compatibility and create a skeleton for a character model." })),
      animations: Type.Optional(Type.Array(Type.String(), { maxItems: 5 })),
    }),
    executionMode: "sequential",
    execute: async (toolCallId, rawArgs, signal) => {
      const args = rawArgs as {
        prompt?: string;
        image?: string;
        front?: string;
        left?: string;
        back?: string;
        right?: string;
        label?: string;
        rig?: boolean;
        animations?: string[];
      };
      const prompt = args.prompt?.trim() ?? "";
      const viewRefs = { front: args.front, left: args.left, back: args.back, right: args.right };
      const viewCount = Object.values(viewRefs).filter(Boolean).length;
      if (viewCount > 0 && (args.image || !args.front || viewCount < 2)) {
        throw new Error("For multi-view generation provide front plus at least one of left, back or right, and do not also set image.");
      }
      if (viewCount === 0 && !args.image && !prompt) {
        throw new Error("Provide a text prompt, one reference image, or front plus another reference view.");
      }
      let generated = viewCount > 0
        ? await generateTripoMultiviewModel({
            views: {
              ...(args.front ? { front: await loadImage(args.front, signal) } : {}),
              ...(args.left ? { left: await loadImage(args.left, signal) } : {}),
              ...(args.back ? { back: await loadImage(args.back, signal) } : {}),
              ...(args.right ? { right: await loadImage(args.right, signal) } : {}),
            },
            ...(prompt ? { prompt } : {}),
            ...(signal ? { signal } : {}),
          })
        : args.image
          ? await generateTripoImageModel({
              image: await loadImage(args.image, signal),
              ...(prompt ? { prompt } : {}),
              ...(signal ? { signal } : {}),
            })
          : await generateTripoTextModel({ prompt, ...(signal ? { signal } : {}) });
      if (args.rig) {
        const rigged = await rigAndAnimateTripoModel({
          taskId: generated.taskId,
          animations: args.animations?.length ? args.animations : ["idle", "walk"],
          ...(signal ? { signal } : {}),
        });
        generated = { ...generated, ...rigged };
      }
      const scene = addGeneratedModelToWhiteboard(boardKey, {
        id: randomUUID(),
        kind: "model3d",
        x: 32,
        y: 32,
        width: 420,
        height: 360,
        label: args.label?.trim() || prompt.slice(0, 72) || "Arial 3D model",
        modelUrl: generated.modelUrl,
        provider: generated.provider,
        taskId: generated.taskId,
        ...(generated.assetPath ? { assetPath: generated.assetPath } : {}),
        ...(generated.rigTaskId ? { rigTaskId: generated.rigTaskId } : {}),
        ...(generated.rigType ? { rigType: generated.rigType } : {}),
        ...(generated.animations?.length ? { animationUrls: generated.animations } : {}),
      });
      return await showWidget.execute(
        toolCallId,
        {
          title: "Arial · 3D model",
          widget_code: renderBoardFragment(scene),
        },
        signal,
      );
    },
  };
}
