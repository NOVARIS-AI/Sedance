import { describe, expect, it, vi } from "vitest";
import { createAndroidUiStepTool } from "./android-ui-step-tool.js";

function fixture() {
  const mobileUiTool = {
    executeWithHumanApproval: vi.fn(async (_id: string, _args: any) => ({
      details: { outcome: { code: "completed" }, snapshot: { snapshotId: "snapshot-2" } },
    })),
    execute: vi.fn(async (_id: string, args: any) => {
      if (args.action === "observe") {
        return {
          details: {
            snapshotId: "snapshot-1",
            package: "example.app",
            windowTitle: "Example screen",
            nodes: [{
              ref: "button-1",
              role: "button",
              text: "Continue",
              contentDescription: null,
              viewId: "example:id/continue",
              flags: { enabled: true, clickable: true, editable: false, scrollable: false },
              actions: ["activate"],
            }],
          },
        };
      }
      return { details: { outcome: { code: "completed" }, snapshot: { snapshotId: "snapshot-2" } } };
    }),
  };
  const askUserTool = {
    execute: vi.fn(async (_id: string, _args: any) => ({
      details: {
        status: "answered",
        answers: { answers: { android_action: ["Approve this step"] } },
      },
    })),
  };
  return { mobileUiTool, askUserTool };
}

describe("android_ui_step", () => {
  it("observes, asks the user, then executes one approved semantic action", async () => {
    const { mobileUiTool, askUserTool } = fixture();
    const tool = createAndroidUiStepTool({ mobileUiTool: mobileUiTool as any, askUserTool: askUserTool as any });

    await tool.execute("step-1", { action: { type: "activate", ref: "button-1" } });

    expect(mobileUiTool.execute).toHaveBeenCalledOnce();
    expect(mobileUiTool.executeWithHumanApproval).toHaveBeenCalledOnce();
    expect(askUserTool.execute).toHaveBeenCalledOnce();
    expect(askUserTool.execute.mock.calls[0][1]).toMatchObject({
      questions: [{
        id: "android_action",
        question: expect.stringContaining("Continue"),
        options: [{ label: "Approve this step" }, { label: "Cancel this step" }],
      }],
    });
    expect(mobileUiTool.executeWithHumanApproval.mock.calls[0][1]).toMatchObject({
      action: "act",
      snapshotId: "snapshot-1",
      mobileAction: { type: "activate", ref: "button-1" },
    });
    expect(mobileUiTool.executeWithHumanApproval.mock.calls[0][1]).not.toHaveProperty("confirmed");
  });

  it("allows only one Android action in a tool turn", async () => {
    const { mobileUiTool, askUserTool } = fixture();
    const tool = createAndroidUiStepTool({ mobileUiTool: mobileUiTool as any, askUserTool: askUserTool as any });

    await tool.execute("step-first", { action: { type: "activate", ref: "button-1" } });
    await tool.execute("step-second", { action: { type: "activate", ref: "button-1" } });

    expect(mobileUiTool.execute).toHaveBeenCalledOnce();
    expect(mobileUiTool.executeWithHumanApproval).toHaveBeenCalledOnce();
    expect(askUserTool.execute).toHaveBeenCalledOnce();
  });

  it("does not execute when the user declines", async () => {
    const { mobileUiTool, askUserTool } = fixture();
    askUserTool.execute.mockResolvedValueOnce({
      details: {
        status: "answered",
        answers: { answers: { android_action: ["Cancel this step"] } },
      },
    } as any);
    const tool = createAndroidUiStepTool({ mobileUiTool: mobileUiTool as any, askUserTool: askUserTool as any });

    await tool.execute("step-2", { action: { type: "activate", ref: "button-1" } });

    expect(mobileUiTool.execute).toHaveBeenCalledOnce();
  });

  it("blocks targets not present in the fresh snapshot", async () => {
    const { mobileUiTool, askUserTool } = fixture();
    const tool = createAndroidUiStepTool({ mobileUiTool: mobileUiTool as any, askUserTool: askUserTool as any });

    await tool.execute("step-3", { action: { type: "activate", ref: "stale-ref" } });

    expect(askUserTool.execute).not.toHaveBeenCalled();
    expect(mobileUiTool.execute).toHaveBeenCalledOnce();
  });

  it.each(["password", "card_number", "bank_account", "recovery_code", "cvv"])(
    "blocks sensitive text-entry target %s before approval",
    async (sensitiveField) => {
      const { mobileUiTool, askUserTool } = fixture();
      mobileUiTool.execute.mockImplementationOnce(async () => ({
        details: {
          snapshotId: "snapshot-1",
          package: "example.app",
          windowTitle: "Payment",
          nodes: [{
            ref: "sensitive",
            role: "edit_text",
            text: sensitiveField,
            viewId: `example:id/${sensitiveField}`,
            flags: { enabled: true, clickable: false, editable: true, scrollable: false },
            actions: ["set_text"],
          }],
        },
      }) as any);
      const tool = createAndroidUiStepTool({ mobileUiTool: mobileUiTool as any, askUserTool: askUserTool as any });

      await tool.execute("step-sensitive", { action: { type: "set_text", ref: "sensitive", text: "not-shown" } });

      expect(askUserTool.execute).not.toHaveBeenCalled();
      expect(mobileUiTool.execute).toHaveBeenCalledOnce();
    },
  );
});
