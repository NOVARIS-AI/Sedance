import { randomUUID } from "node:crypto";
import path from "node:path";
import { Type } from "typebox";
import { sniffImageMimeType } from "../../image-generation/image-assets.js";
import { loadMediaToolReferences } from "./media-tool-shared.js";
import { generateTripoTextModel } from "../../sedance/arial/tripo-provider.js";
import {
  generateArialImage,
  generateArialMultiview,
  persistArialGlb,
  rigAndAnimateArial,
  uploadArialReference,
} from "../../sedance/arial/advanced-workflows.js";
import { renderBoardFragment } from "../../sedance/whiteboard/page.js";
import { addGeneratedModelToWhiteboard } from "./whiteboard-tool.js";
import type { AnyAgentTool } from "./common.js";

export function createArial3DTool(options: {
  showWidget: AnyAgentTool;
  boardKey: string;
  workspaceDir?: string;
  cwd?: string;
  sandbox?: Parameters<typeof loadMediaToolReferences>[0]["sandbox"];
}): AnyAgentTool {
  const { showWidget, boardKey } = options;
  return {
    label: "Arial 3D Generator",
    name: "arial_generate_3d",
    description:
      "Arial creates 3D assets from text, one reference image, or 2-4 reference views; it can also rig and animate a prior Tripo task. " +
      "Generated GLBs are copied into Sedance's persistent arial-models media library before being added to Whiteboard. " +
      "For multi-view, provide a front view and at least one of left/back/right. References must be public HTTPS URLs or Tripo file tokens.",
    parameters: Type.Object({
      mode: Type.Optional(Type.String({ enum: ["text", "image", "multiview", "rig-animate"], default: "text" })),
      prompt: Type.Optional(Type.String({ maxLength: 2000 })),
      label: Type.Optional(Type.String({ maxLength: 80 })),
      image: Type.Optional(Type.String({ maxLength: 4096, description: "Reference image path, file URL, data URL or HTTPS URL." })),
      imageUrl: Type.Optional(Type.String({ maxLength: 4096 })),
      imageFileToken: Type.Optional(Type.String({ maxLength: 256 })),
      front: Type.Optional(Type.String({ maxLength: 4096, description: "Front reference image path or URL." })),
      frontUrl: Type.Optional(Type.String({ maxLength: 4096 })),
      frontFileToken: Type.Optional(Type.String({ maxLength: 256 })),
      left: Type.Optional(Type.String({ maxLength: 4096 })),
      leftUrl: Type.Optional(Type.String({ maxLength: 4096 })),
      leftFileToken: Type.Optional(Type.String({ maxLength: 256 })),
      back: Type.Optional(Type.String({ maxLength: 4096 })),
      backUrl: Type.Optional(Type.String({ maxLength: 4096 })),
      backFileToken: Type.Optional(Type.String({ maxLength: 256 })),
      right: Type.Optional(Type.String({ maxLength: 4096 })),
      rightUrl: Type.Optional(Type.String({ maxLength: 4096 })),
      rightFileToken: Type.Optional(Type.String({ maxLength: 256 })),
      sourceTaskId: Type.Optional(Type.String({ maxLength: 256 })),
      rigType: Type.Optional(Type.String({ enum: ["biped", "quadruped", "hexapod", "octopod", "avian", "serpentine", "aquatic", "others"] })),
      animation: Type.Optional(Type.String({ maxLength: 80 })),
    }),
    executionMode: "sequential",
    execute: async (toolCallId, rawArgs, signal) => {
      const args = rawArgs as {
        mode?: "text" | "image" | "multiview" | "rig-animate";
        prompt?: string; label?: string; image?: string; imageUrl?: string; imageFileToken?: string;
        front?: string; frontUrl?: string; frontFileToken?: string; left?: string; leftUrl?: string; leftFileToken?: string;
        back?: string; backUrl?: string; backFileToken?: string; right?: string; rightUrl?: string; rightFileToken?: string;
        sourceTaskId?: string; rigType?: "biped" | "quadruped" | "hexapod" | "octopod" | "avian" | "serpentine" | "aquatic" | "others";
        animation?: string;
      };
      const mode = args.mode ?? "text";
      const resolveReference = async (raw: string): Promise<{ url?: string; fileToken?: string }> => {
        const loaded = await loadMediaToolReferences({
          inputs: [raw],
          toolName: "image_generate",
          expectedKind: "image",
          sandbox: options.sandbox ?? null,
          workspaceDir: options.workspaceDir,
          cwd: options.cwd,
          maxBytes: 20 * 1024 * 1024,
          signal,
          mapRemote: (url) => ({ url }),
          mapMedia: (media) => ({
            buffer: media.buffer,
            mimeType: ("contentType" in media && media.contentType) || ("mimeType" in media && media.mimeType) || "image/png",
          }),
        });
        const source = loaded[0]?.source as { url?: string; buffer?: Buffer; mimeType?: string } | undefined;
        if (!source) throw new Error("Reference image could not be loaded.");
        if (source.url) return { url: source.url };
        if (!source.buffer) throw new Error("Reference image has no readable bytes.");
        const detected = sniffImageMimeType(source.buffer, source.mimeType ?? "image/png");
        if (!["image/png", "image/jpeg", "image/webp"].includes(detected.mimeType)) {
          throw new Error("Arial accepts PNG, JPEG and WebP reference images.");
        }
        const extension = detected.mimeType === "image/jpeg" ? "jpg" : detected.mimeType.split("/")[1];
        const filename = "arial-reference-" + randomUUID() + "." + extension;
        const fileToken = await uploadArialReference({
          bytes: source.buffer,
          mimeType: detected.mimeType as "image/png" | "image/jpeg" | "image/webp",
          filename,
          ...(signal ? { signal } : {}),
        });
        return { fileToken };
      };
      let generated: { provider: "tripo"; taskId: string; modelUrl: string; rigged?: boolean; animation?: string };
      if (mode === "image") {
        const reference = args.imageFileToken
          ? { fileToken: args.imageFileToken }
          : await resolveReference(args.image ?? args.imageUrl ?? "");
        generated = await generateArialImage({
          image: reference,
          ...(args.prompt ? { prompt: args.prompt } : {}),
          ...(signal ? { signal } : {}),
        });
      } else if (mode === "multiview") {
        generated = await generateArialMultiview({
          views: {
            ...(args.frontFileToken ? { front: { fileToken: args.frontFileToken } } : (args.front || args.frontUrl) ? { front: await resolveReference(args.front ?? args.frontUrl!) } : {}),
            ...(args.leftFileToken ? { left: { fileToken: args.leftFileToken } } : (args.left || args.leftUrl) ? { left: await resolveReference(args.left ?? args.leftUrl!) } : {}),
            ...(args.backFileToken ? { back: { fileToken: args.backFileToken } } : (args.back || args.backUrl) ? { back: await resolveReference(args.back ?? args.backUrl!) } : {}),
            ...(args.rightFileToken ? { right: { fileToken: args.rightFileToken } } : (args.right || args.rightUrl) ? { right: await resolveReference(args.right ?? args.rightUrl!) } : {}),
          },
          ...(args.prompt ? { prompt: args.prompt } : {}),
          ...(signal ? { signal } : {}),
        });
      } else if (mode === "rig-animate") {
        if (!args.sourceTaskId?.trim()) throw new Error("rig-animate mode requires sourceTaskId from a previous Arial generation.");
        generated = await rigAndAnimateArial({
          taskId: args.sourceTaskId.trim(),
          ...(args.rigType ? { rigType: args.rigType } : {}),
          ...(args.animation ? { animation: args.animation } : {}),
          ...(signal ? { signal } : {}),
        });
      } else {
        if (!args.prompt?.trim()) throw new Error("text mode requires a prompt.");
        generated = await generateTripoTextModel({ prompt: args.prompt, ...(signal ? { signal } : {}) });
      }
      const saved = await persistArialGlb({ modelUrl: generated.modelUrl, ...(signal ? { signal } : {}) });
      const scene = addGeneratedModelToWhiteboard(boardKey, {
        id: randomUUID(),
        kind: "model3d",
        x: 32,
        y: 32,
        width: 420,
        height: 360,
        label: args.label?.trim() || args.prompt?.slice(0, 72) || "Arial 3D model",
        modelUrl: generated.modelUrl,
        provider: generated.provider,
        taskId: generated.taskId,
        assetPath: saved.path,
        ...(generated.animation ? { animation: generated.animation } : {}),
      });
      return await options.showWidget.execute(
        toolCallId,
        {
          title: generated.rigged ? "Arial · Rigged & animated 3D model" : "Arial · 3D model",
          widget_code: renderBoardFragment(scene),
        },
        signal,
      );
    },
  };
}
