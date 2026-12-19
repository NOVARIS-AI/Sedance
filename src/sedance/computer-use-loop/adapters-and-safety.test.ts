import { describe, expect, it } from "vitest";
import { createAndroidAdapters } from "./android-adapter.js";
import { createCuaAdapters, parseCuaElements } from "./cua-adapter.js";
import { createLiveFramePerceiver } from "./live-frames.js";
import { createOverlayAnnotator, type OverlayMessage } from "./overlay.js";
import { createKillSwitch, isSensitiveAction, withReviewPause } from "./safety.js";
import type { Observation } from "./types.js";
import { runVoiceSession, type Transcript } from "./voice.js";

const obs = (label: string): Observation => ({
  id: "o",
  elements: [{ ref: "e1", role: "button", label, bounds: { x: 1, y: 2, width: 3, height: 4 } }],
});

describe("cua adapter", () => {
  it("parses nested accessibility refs", () => {
    const elements = parseCuaElements({ tree: { children: [{ elementRef: "a", role: "button", title: "OK" }] } });
    expect(elements).toHaveLength(1);
    expect(elements[0]?.label).toBe("OK");
  });

  it("maps actions to computer.act params and flags stale refs", async () => {
    const calls: Record<string, unknown>[] = [];
    const { executor } = createCuaAdapters({
      windowRef: "w1",
      act: async (params) => {
        calls.push(params);
        if (params.elementRef === "old") {
          throw new Error("element ref expired");
        }
        return {};
      },
    });
    expect(await executor.execute({ kind: "click", ref: "e1" }, obs("x"))).toEqual({ ok: true });
    expect(calls[0]).toEqual({ action: "click", windowRef: "w1", elementRef: "e1" });
    const stale = await executor.execute({ kind: "click", ref: "old" }, obs("x"));
    expect(stale.ok === false && stale.reason).toBe("stale_ref");
    const unsupported = await executor.execute({ kind: "drag", fromRef: "a", toRef: "b" }, obs("x"));
    expect(unsupported.ok).toBe(false);
  });
});

describe("android adapter", () => {
  it("snapshots nodes and maps back to a global action", async () => {
    const calls: [string, Record<string, unknown>][] = [];
    const { perceiver, executor } = createAndroidAdapters({
      invoke: async (op, args) => {
        calls.push([op, args]);
        return op === "snapshot" ? { id: "s1", nodes: [{ ref: "n1", role: "button", text: "Save" }] } : { ok: true };
      },
    });
    const observation = await perceiver.observe();
    expect(observation.elements[0]?.label).toBe("Save");
    await executor.execute({ kind: "key", keys: "Back" }, observation);
    expect(calls[1]?.[0]).toBe("globalAction");
  });
});

describe("safety", () => {
  it("flags consequential and unverifiable clicks and keyboard actions", () => {
    expect(isSensitiveAction({ kind: "click", ref: "e1" }, obs("Send message"))).toBe(true);
    expect(isSensitiveAction({ kind: "click", ref: "e1" }, obs("Open"))).toBe(false);
    expect(isSensitiveAction({ kind: "click", ref: "missing" }, obs("Open"))).toBe(true);
    expect(isSensitiveAction({ kind: "click", ref: "e1" }, obs(""))).toBe(true);
    expect(isSensitiveAction({ kind: "key", keys: "Enter" }, obs("Open"))).toBe(true);
    expect(isSensitiveAction({ kind: "key", keys: "Ctrl + Alt + Delete" }, obs("Open"))).toBe(true);
    expect(isSensitiveAction({ kind: "key", keys: "ArrowDown" }, obs("Open"))).toBe(false);
    expect(isSensitiveAction({ kind: "drag", fromRef: "a", toRef: "b" }, obs("Open"))).toBe(true);
  });

  it("stops on double escape and user takeover", () => {
    const a = createKillSwitch();
    a.pressEscape(0);
    expect(a.stopped).toBe(false);
    a.pressEscape(500);
    expect(a.reason).toBe("escape-twice");
    const b = createKillSwitch();
    b.pressEscape(0);
    b.pressEscape(5000);
    expect(b.stopped).toBe(false);
    b.userInput();
    expect(b.reason).toBe("user-takeover");
  });

  it("denies after the review pause if stopped", async () => {
    const kill = createKillSwitch();
    const gate = withReviewPause(async () => true, { pauseMs: 20, signal: kill.signal });
    const pending = gate({ kind: "click", ref: "e1" }, obs("Send"));
    kill.stop();
    expect(await pending).toBe(false);
  });
});

describe("live frames and overlay", () => {
  it("serves fresh pushed frames and falls back when stale", async () => {
    let fallbackCalls = 0;
    const live = createLiveFramePerceiver({
      maxAgeMs: 1000,
      fallback: { observe: async () => ({ id: `f${++fallbackCalls}`, elements: [] }) },
    });
    live.push({ id: "pushed", elements: [] });
    expect((await live.observe()).id).toBe("pushed");
    live.push({ id: "old", elements: [] }, Date.now() - 5000);
    expect((await live.observe()).id).toBe("f1");
  });

  it("circles the target element", async () => {
    const sent: OverlayMessage[] = [];
    const overlay = createOverlayAnnotator((message) => void sent.push(message));
    expect(await overlay.pointAt({ kind: "click", ref: "e1" }, obs("Save"))).toBe(true);
    expect(sent[0]?.kind).toBe("circle");
  });
});

describe("voice", () => {
  it("barges in on a new final transcript and stops on 'stop'", async () => {
    const aborted: string[] = [];
    const items: Transcript[] = [
      { text: "open settings", final: false },
      { text: "open settings", final: true },
      { text: "open mail", final: true },
      { text: "stop", final: true },
    ];
    let stops = 0;
    await runVoiceSession({
      transcripts: (async function* () {
        yield* items;
      })(),
      startGoal: async (goal, signal) => {
        signal.addEventListener("abort", () => aborted.push(goal));
      },
      onStop: () => void stops++,
    });
    expect(aborted).toHaveLength(2);
    expect(stops).toBe(1);
  });
});
