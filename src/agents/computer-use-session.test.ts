import { describe, expect, it, vi } from "vitest";
import {
  createComputerSession,
  type ComputerAction,
  type ComputerFrame,
} from "./computer-use-session.js";

const action = (overrides: Partial<ComputerAction> = {}): ComputerAction => ({
  id: "action-1",
  kind: "click",
  payload: { target: "Continue" },
  ...overrides,
});

function source() {
  let frameListener: ((frame: ComputerFrame) => void) | undefined;
  let audioListener: ((chunk: Uint8Array) => void) | undefined;
  const unsubscribeFrames = vi.fn(() => { frameListener = undefined; });
  const unsubscribeAudio = vi.fn(() => { audioListener = undefined; });
  return {
    value: {
      subscribeFrames(listener: (frame: ComputerFrame) => void) {
        frameListener = listener;
        return unsubscribeFrames;
      },
      subscribeAudio(listener: (chunk: Uint8Array) => void) {
        audioListener = listener;
        return unsubscribeAudio;
      },
    },
    emitFrame(frame: ComputerFrame) { frameListener?.(frame); },
    emitAudio(chunk: Uint8Array) { audioListener?.(chunk); },
    unsubscribeFrames,
    unsubscribeAudio,
  };
}

describe("real-time computer-use session", () => {
  it("forwards live frames and audio without storing them", () => {
    const media = source();
    const onFrame = vi.fn();
    const onAudioChunk = vi.fn();
    const session = createComputerSession({
      source: media.value,
      executor: { execute: vi.fn() },
      safety: { review: async () => ({ decision: "allow" }) },
      observer: { onFrame, onAudioChunk },
    });

    session.start();
    const frame: ComputerFrame = {
      sequence: 1,
      capturedAtMs: 100,
      mimeType: "image/jpeg",
      data: new Uint8Array([1, 2, 3]),
    };
    const audio = new Uint8Array([4, 5]);
    media.emitFrame(frame);
    media.emitAudio(audio);

    expect(onFrame).toHaveBeenCalledWith(frame);
    expect(onAudioChunk).toHaveBeenCalledWith(audio);
    session.stop();
    expect(media.unsubscribeFrames).toHaveBeenCalledOnce();
    expect(media.unsubscribeAudio).toHaveBeenCalledOnce();
  });

  it("requires an explicit approval before a sensitive action executes", async () => {
    const media = source();
    const execute = vi.fn(async () => ({ status: "completed" as const }));
    let requested!: () => void;
    const approvalRequested = new Promise<void>((resolve) => { requested = resolve; });
    const session = createComputerSession({
      source: media.value,
      executor: { execute },
      safety: { review: async () => ({ decision: "approval_required", reason: "External side effect" }) },
      observer: { onEvent: (event) => { if (event.type === "approval_requested") requested(); } },
    });
    session.start();

    const result = session.submitAction(action());
    await approvalRequested;
    const approved = await session.approveAction("action-1");
    expect(approved.status).toBe("completed");
    await expect(result).resolves.toMatchObject({ status: "completed" });
    expect(execute).toHaveBeenCalledOnce();
  });

  it("denies actions when the safety policy rejects them", async () => {
    const media = source();
    const execute = vi.fn();
    const session = createComputerSession({
      source: media.value,
      executor: { execute },
      safety: { review: async () => ({ decision: "deny", reason: "Not permitted" }) },
    });
    session.start();

    await expect(session.submitAction(action())).resolves.toEqual({
      status: "denied",
      message: "Not permitted",
    });
    expect(execute).not.toHaveBeenCalled();
  });

  it("gives the user control priority and aborts an active agent action", async () => {
    const media = source();
    let started!: () => void;
    const actionStarted = new Promise<void>((resolve) => { started = resolve; });
    const execute = vi.fn((_action: ComputerAction, signal: AbortSignal) =>
      new Promise<{ status: "cancelled" }>((resolve) => {
        started();
        signal.addEventListener("abort", () => resolve({ status: "cancelled" }), { once: true });
      }),
    );
    const session = createComputerSession({
      source: media.value,
      executor: { execute },
      safety: { review: async () => ({ decision: "allow" }) },
    });
    session.start();

    const result = session.submitAction(action());
    await actionStarted;
    session.takeUserControl();
    await expect(result).resolves.toMatchObject({ status: "cancelled" });
    expect(session.hasUserControl()).toBe(true);
    await expect(session.submitAction(action({ id: "action-2" }))).resolves.toMatchObject({
      status: "cancelled",
    });
    session.resumeAgentControl();
    expect(session.hasUserControl()).toBe(false);
  });

  it("rejects malformed and oversized action payloads", async () => {
    const media = source();
    const execute = vi.fn();
    const session = createComputerSession({
      source: media.value,
      executor: { execute },
      safety: { review: async () => ({ decision: "allow" }) },
    });
    session.start();

    await expect(session.submitAction(action({ id: "" }))).resolves.toMatchObject({ status: "denied" });
    await expect(
      session.submitAction(action({ payload: { text: "x".repeat(33_000) } })),
    ).resolves.toMatchObject({ status: "denied" });
    expect(execute).not.toHaveBeenCalled();
  });

  it("stops media delivery and cancels pending approvals", async () => {
    const media = source();
    const execute = vi.fn();
    let requested!: () => void;
    const approvalRequested = new Promise<void>((resolve) => { requested = resolve; });
    const session = createComputerSession({
      source: media.value,
      executor: { execute },
      safety: { review: async () => ({ decision: "approval_required", reason: "Confirm" }) },
      observer: { onEvent: (event) => { if (event.type === "approval_requested") requested(); } },
    });
    session.start();

    const pending = session.submitAction(action());
    await approvalRequested;
    session.stop();

    await expect(pending).resolves.toMatchObject({ status: "cancelled" });
    expect(session.isRunning()).toBe(false);
  });
});
