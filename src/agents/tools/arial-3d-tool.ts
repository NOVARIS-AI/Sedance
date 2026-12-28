import { randomUUID } from "node:crypto";
import { Type } from "typebox";
import { generateTripoTextModel } from "../../sedance/arial/tripo-provider.js";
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
      "Use Arial to generate a real textured 3D model from a text prompt through the configured Tripo provider, then place the GLB model in the current Sedance Whiteboard. " +
      "The model preview supports orbit and zoom. This first provider path accepts text prompts; image and multi-view reference uploads are a later extension.",
    parameters: Type.Object({
      prompt: Type.String({ minLength: 1, maxLength: 2000 }),
      label: Type.Optional(Type.String({ maxLength: 80 })),
    }),
    executionMode: "sequential",
    execute: async (toolCallId, rawArgs, signal) => {
      const args = rawArgs as { prompt: string; label?: string };
      const generated = await generateTripoTextModel({
        prompt: args.prompt,
        ...(signal ? { signal } : {}),
      });
      const scene = addGeneratedModelToWhiteboard(boardKey, {
        id: randomUUID(),
        kind: "model3d",
        x: 32,
        y: 32,
        width: 420,
        height: 360,
        label: args.label?.trim() || args.prompt.slice(0, 72),
        modelUrl: generated.modelUrl,
        provider: generated.provider,
        taskId: generated.taskId,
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
