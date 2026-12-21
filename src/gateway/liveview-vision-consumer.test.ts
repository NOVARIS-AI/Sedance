import { afterEach, describe, expect, it, vi } from "vitest";
import type { NodeEventContext } from "./server-node-events-types.js";
import { clearLiveViewSessionsForTests, acceptLiveViewFrame, startLiveViewSession, stopLiveViewSession } from "./liveview-frame-session.js";

const mocks = vi.hoisted(() => ({
  runMediaUnderstandingFile: vi.fn(),
}));

vi.mock("../media-understanding/runtime.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../media-understanding/runtime.js")>()),
  runMediaUnderstandingFile: mocks.runMediaUnderstandingFile,
}));

import {
  clearLiveViewVisionStateForTests,
  consumeLiveViewFrame,
} from "./liveview-vision-consumer.js";

afterEach(() => {
  clearLiveViewSessionsForTests();
  clearLiveViewVisionStateForTests();
  mocks.runMediaUnderstandingFile.mockReset();
});

function makeContext() {
  return {
    broadcast: vi.fn(),
    logGateway: { warn: vi.fn() },
  } as unknown as NodeEventContext;
}

function acceptFrame(nodeId = "phone", connId = "conn-1") {
  startLiveViewSession(nodeId, connId, 1_000);
  const result = acceptLiveViewFrame(
    nodeId,
    connId,
    {
      sequence: 1,
      capturedAtElapsedMs: 10,
      width: 320,
      height: 240,
      mimeType: "image/jpeg",
      data: Buffer.from("jpeg-frame").toString("base64"),
    },
    2_000,
  );
  if (!result.ok) throw new Error(result.reason);
  return result.frame;
}

describe("Live View vision consumer", () => {
  it("passes a temporary JPEG to configured image understanding and publishes a concise observation", async () => {
    mocks.runMediaUnderstandingFile.mockResolvedValue({
      text: "Settings screen is open.",
      provider: "vision-provider",
      model: "vision-model",
    });
    const ctx = makeContext();
    const frame = acceptFrame();

    expect(
      consumeLiveViewFrame({
        ctx,
        nodeId: "phone",
        connId: "conn-1",
        frame,
        cfg: {} as never,
        now: 2_000,
      }),
    ).toBe(true);

    await vi.waitFor(() => expect(ctx.broadcast).toHaveBeenCalledOnce());
    expect(mocks.runMediaUnderstandingFile).toHaveBeenCalledWith(
      expect.objectContaining({
        capability: "image",
        mime: "image/jpeg",
        prompt: expect.stringContaining("You are observing a live sequence of phone-screen frames."),
        scopeContext: { sessionKey: "node-phone", channel: "node", chatType: "private" },
      }),
    );
    expect(ctx.broadcast).toHaveBeenCalledWith(
      "node.liveview.observation",
      expect.objectContaining({
        nodeId: "phone",
        sequence: 1,
        text: "Settings screen is open.",
        provider: "vision-provider",
        model: "vision-model",
      }),
      { dropIfSlow: true, sessionKeys: ["node-phone"] },
    );
  });


  it("carries the previous observation into the next sampled frame", async () => {
    mocks.runMediaUnderstandingFile
      .mockResolvedValueOnce({ text: "A video app is showing a title card." })
      .mockResolvedValueOnce({ text: "The video has moved to a new scene." });
    const ctx = makeContext();
    const firstFrame = acceptFrame();

    consumeLiveViewFrame({
      ctx, nodeId: "phone", connId: "conn-1", frame: firstFrame, cfg: {} as never, now: 2_000,
    });
    await vi.waitFor(() => expect(ctx.broadcast).toHaveBeenCalledOnce());

    const next = acceptLiveViewFrame(
      "phone",
      "conn-1",
      {
        sequence: 2,
        capturedAtElapsedMs: 20,
        width: 320,
        height: 240,
        mimeType: "image/jpeg",
        data: Buffer.from("next-jpeg-frame").toString("base64"),
      },
      5_000,
    );
    if (!next.ok) throw new Error(next.reason);

    consumeLiveViewFrame({
      ctx, nodeId: "phone", connId: "conn-1", frame: next.frame, cfg: {} as never, now: 5_000,
    });
    await vi.waitFor(() => expect(ctx.broadcast).toHaveBeenCalledTimes(2));
    expect(mocks.runMediaUnderstandingFile).toHaveBeenLastCalledWith(
      expect.objectContaining({
        prompt: expect.stringContaining(
          "Previous observation (frame 1): A video app is showing a title card.",
        ),
      }),
    );
  });

  it("does not publish a delayed observation after the Live View session stops", async () => {
    let resolveVision!: (value: unknown) => void;
    mocks.runMediaUnderstandingFile.mockReturnValue(
      new Promise((resolve) => {
        resolveVision = resolve;
      }),
    );
    const ctx = makeContext();
    const frame = acceptFrame();

    consumeLiveViewFrame({
      ctx,
      nodeId: "phone",
      connId: "conn-1",
      frame,
      cfg: {} as never,
      now: 2_000,
    });
    await vi.waitFor(() => expect(mocks.runMediaUnderstandingFile).toHaveBeenCalledOnce());
    stopLiveViewSession("phone", "conn-1");
    resolveVision({ text: "Stale screen." });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(ctx.broadcast).not.toHaveBeenCalled();
  });

  it("allows only one in-flight vision request per paired node connection", async () => {
    mocks.runMediaUnderstandingFile.mockResolvedValue({ text: "Latest screen." });
    const ctx = makeContext();
    const frame = acceptFrame();

    expect(consumeLiveViewFrame({
      ctx, nodeId: "phone", connId: "conn-1", frame, cfg: {} as never, now: 2_000,
    })).toBe(true);
    expect(consumeLiveViewFrame({
      ctx, nodeId: "phone", connId: "conn-1", frame, cfg: {} as never, now: 5_000,
    })).toBe(false);
    expect(mocks.runMediaUnderstandingFile).toHaveBeenCalledOnce();
    await vi.waitFor(() => expect(ctx.broadcast).toHaveBeenCalledOnce());
  });
});
