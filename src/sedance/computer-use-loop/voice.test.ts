import { describe, expect, it, vi } from "vitest";
import { runVoiceSession, type Transcript } from "./voice.js";

async function* transcripts(items: Transcript[]): AsyncGenerator<Transcript> {
  for (const item of items) yield item;
}

describe("runVoiceSession", () => {
  it("ignores interim and blank transcripts", async () => {
    const startGoal = vi.fn(async () => undefined);
    await runVoiceSession({
      transcripts: transcripts([
        { text: "open settings", final: false },
        { text: "   ", final: true },
      ]),
      startGoal,
    });
    expect(startGoal).not.toHaveBeenCalled();
  });

  it("starts only final commands and supersedes the previous task", async () => {
    const signals: AbortSignal[] = [];
    const startGoal = vi.fn(async (_goal: string, signal: AbortSignal) => {
      signals.push(signal);
    });
    await runVoiceSession({
      transcripts: transcripts([
        { text: "first task", final: true },
        { text: "second task", final: true },
      ]),
      startGoal,
    });
    expect(startGoal).toHaveBeenCalledTimes(2);
    expect(startGoal).toHaveBeenNthCalledWith(1, "first task", expect.any(AbortSignal));
    expect(startGoal).toHaveBeenNthCalledWith(2, "second task", expect.any(AbortSignal));
    expect(signals[0]?.aborted).toBe(true);
    expect(signals[1]?.aborted).toBe(false);
  });

  it("stops the active task and does not dispatch the stop phrase", async () => {
    const signals: AbortSignal[] = [];
    const onStop = vi.fn();
    const startGoal = vi.fn(async (_goal: string, signal: AbortSignal) => {
      signals.push(signal);
    });
    await runVoiceSession({
      transcripts: transcripts([
        { text: "organise my files", final: true },
        { text: "never   mind!", final: true },
      ]),
      startGoal,
      onStop,
    });
    expect(startGoal).toHaveBeenCalledTimes(1);
    expect(signals[0].aborted).toBe(true);
    expect(onStop).toHaveBeenCalledTimes(1);
  });

  it("continues accepting commands when a host adapter throws synchronously", async () => {
    const startGoal = vi.fn()
      .mockImplementationOnce(() => { throw new Error("host unavailable"); })
      .mockResolvedValueOnce(undefined);
    await expect(runVoiceSession({
      transcripts: transcripts([
        { text: "first", final: true },
        { text: "second", final: true },
      ]),
      startGoal,
    })).resolves.toBeUndefined();
    expect(startGoal).toHaveBeenCalledTimes(2);
  });

  it("waits for outstanding tasks when the transcript stream closes", async () => {
    let finish!: () => void;
    const completed = new Promise<void>((resolve) => { finish = resolve; });
    const startGoal = vi.fn(async () => completed);
    const session = runVoiceSession({
      transcripts: transcripts([{ text: "finish this task", final: true }]),
      startGoal,
    });
    await Promise.resolve();
    let settled = false;
    void session.then(() => { settled = true; });
    await Promise.resolve();
    expect(settled).toBe(false);
    finish();
    await expect(session).resolves.toBeUndefined();
  });
});
