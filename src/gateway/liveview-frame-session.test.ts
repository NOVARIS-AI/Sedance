import { afterEach, describe, expect, it } from "vitest";
import {
  acceptLiveViewFrame,
  clearLiveViewSessionsForTests,
  getLiveViewFrame,
  startLiveViewSession,
  stopLiveViewSession,
} from "./liveview-frame-session.js";

afterEach(() => clearLiveViewSessionsForTests());

const frame = (sequence = 1, data = Buffer.from("jpeg").toString("base64")) => ({
  sequence, capturedAtElapsedMs: 10, width: 320, height: 240, mimeType: "image/jpeg", data,
});

describe("Live View frame session", () => {
  it("requires an active session for the exact node connection", () => {
    expect(acceptLiveViewFrame("phone", "conn-a", frame(), 1_000)).toEqual({
      ok: false, reason: "session_not_started",
    });
    startLiveViewSession("phone", "conn-a", 1_000);
    expect(acceptLiveViewFrame("phone", "conn-b", frame(), 2_000)).toEqual({
      ok: false, reason: "session_not_started",
    });
  });

  it("accepts a bounded JPEG frame in memory and exposes only the latest frame", () => {
    startLiveViewSession("phone", "conn-a", 1_000);
    const accepted = acceptLiveViewFrame("phone", "conn-a", frame(), 2_000);
    expect(accepted.ok).toBe(true);
    expect(getLiveViewFrame("phone", "conn-a")?.bytes.toString()).toBe("jpeg");
  });

  it("rejects malformed, stale and too-frequent frames", () => {
    startLiveViewSession("phone", "conn-a", 1_000);
    expect(acceptLiveViewFrame("phone", "conn-a", { ...frame(), mimeType: "text/plain" }, 2_000))
      .toEqual({ ok: false, reason: "invalid_frame" });
    expect(acceptLiveViewFrame("phone", "conn-a", frame(), 2_000).ok).toBe(true);
    expect(acceptLiveViewFrame("phone", "conn-a", frame(2), 2_500))
      .toEqual({ ok: false, reason: "rate_limited" });
    expect(acceptLiveViewFrame("phone", "conn-a", frame(1), 3_000))
      .toEqual({ ok: false, reason: "stale_sequence" });
  });

  it("clears the session on stop", () => {
    startLiveViewSession("phone", "conn-a", 1_000);
    expect(stopLiveViewSession("phone", "conn-a")).toBe(true);
    expect(getLiveViewFrame("phone", "conn-a")).toBeUndefined();
  });

  it("expires idle sessions when the latest frame is read", () => {
    startLiveViewSession("phone", "conn-a", 1_000);
    expect(getLiveViewFrame("phone", "conn-a", 16_001)).toBeUndefined();
  });
});
