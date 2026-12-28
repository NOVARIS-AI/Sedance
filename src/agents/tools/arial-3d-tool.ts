import { randomUUID } from "node:crypto";
import { Type } from "typebox";
import { generateTripoTextModel } from "../../sedance/arial/tripo-provider.js";
import {
  generateArialImage,
  generateArialMultiview,
  persistArialGlb,
  rigAndAnimateArial,
} from "../../sedance/arial/advanced-workflows.js";
import { renderBoardFragment } from "../../sedance/whiteboard/page.js";
import { addGeneratedModelToWhiteboard } from "./whiteboard-tool.js";
import type { AnyAgentTool } from "./common.js";

export function createArial3DTool(options: {
  showWidget: AnyAgentTool;
  boardKey: string;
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
      imageUrl: Type.Optional(Type.String({ maxLength: 4096 })),
      imageFileToken: Type.Optional(Type.String({ maxLength: 256 })),
      frontUrl: Type.Optional(Type.String({ maxLength: 4096 })),
      frontFileToken: Type.Optional(Type.String({ maxLength: 256 })),
      leftUrl: Type.Optional(Type.String({ maxLength: 4096 })),
      leftFileToken: Type.Optional(Type.String({ maxLength: 256 })),
      backUrl: Type.Optional(Type.String({ maxLength: 4096 })),
      backFileToken: Type.Optional(Type.String({ maxLength: 256 })),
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
        prompt?: string; label?: string; imageUrl?: string; imageFileToken?: string;
        frontUrl?: string; frontFileToken?: string; leftUrl?: string; leftFileToken?: string;
        backUrl?: string; backFileToken?: string; rightUrl?: string; rightFileToken?: string;
        sourceTaskId?: string; rigType?: "biped" | "quadruped" | "hexapod" | "octopod" | "avian" | "serpentine" | "aquatic" | "others";
        animation?: string;
      };
      const mode = args.mode ?? "text";
      let generated: { provider: "tripo"; taskId: string; modelUrl: string; rigged?: boolean; animation?: string };
      if (mode === "image") {
        if (!args.imageUrl && !args.imageFileToken) throw new Error("image mode requires imageUrl or imageFileToken.");
        generated = await generateArialImage({
          image: { ...(args.imageUrl ? { url: args.imageUrl } : {}), ...(args.imageFileToken ? { fileToken: args.imageFileToken } : {}) },
          ...(args.prompt ? { prompt: args.prompt } : {}),
          ...(signal ? { signal } : {}),
        });
      } else if (mode === "multiview") {
        generated = await generateArialMultiview({
          views: {
            ...(args.frontUrl || args.frontFileToken ? { front: { ...(args.frontUrl ? { url: args.frontUrl } : {}), ...(args.frontFileToken ? { fileToken: args.frontFileToken } : {}) } } : {}),
            ...(args.leftUrl || args.leftFileToken ? { left: { ...(args.leftUrl ? { url: args.leftUrl } : {}), ...(args.leftFileToken ? { fileToken: args.leftFileToken } : {}) } } : {}),
            ...(args.backUrl || args.backFileToken ? { back: { ...(args.backUrl ? { url: args.backUrl } : {}), ...(args.backFileToken ? { fileToken: args.backFileToken } : {}) } } : {}),
            ...(args.rightUrl || args.rightFileToken ? { right: { ...(args.rightUrl ? { url: args.rightUrl } : {}), ...(args.rightFileToken ? { fileToken: args.rightFileToken } : {}) } } : {}),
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
