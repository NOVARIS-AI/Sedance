import { describe, expect, it } from "vitest";

import { createLiveSessionController } from "./live-session-controller.js";

describe("SEDANCE live session controller", () => {
  it("requires explicit media permission before starting", () => {
    const session = createLiveSessionController({ sessionId: "live-1" });
    expect(() => session.start()).toThrow(/explicitly permitted/);
    session.requestPermission("screen");
    expect(() => session.start()).toThrow(/Resolve all media permissions/);
    session.grantPermission("screen");
    expect(session.start().status).toBe("live");
  });

  it("supports pause, resume and assistant interruption", () => {
    const session = createLiveSessionController({ sessionId: "live-2" });
    session.requestPermission("microphone");
    session.grantPermission("microphone");
    session.start();
    expect(session.interruptAssistant("user spoke").assistantInterrupted).toBe(true);
    expect(session.resumeAssistant().assistantInterrupted).toBe(false);
    expect(session.pause().status).toBe("paused");
    expect(session.resume().status).toBe("live");
  });

  it("does not start when any requested media permission is unresolved", () => {
    const session = createLiveSessionController({ sessionId: "live-3" });
    session.requestPermission("screen");
    session.requestPermission("microphone");
    session.grantPermission("screen");
    expect(() => session.start()).toThrow(/Resolve all media permissions/);
    session.denyPermission("microphone", "user declined");
    expect(session.start().status).toBe("live");
    expect(session.snapshot().permittedSources).toEqual(["screen"]);
  });

  it("makes stop terminal and idempotent", () => {
    const session = createLiveSessionController({ sessionId: "live-4" });
    session.requestPermission("screen");
    session.grantPermission("screen");
    session.start();
    expect(session.stop("user stop").status).toBe("stopped");
    expect(session.stop().status).toBe("stopped");
    expect(() => session.resume()).toThrow(/stopped/);
  });

  it("records deterministic event order", () => {
    let tick = 0;
    const session = createLiveSessionController({ sessionId: "live-5", now: () => ++tick });
    session.requestPermission("camera");
    session.grantPermission("camera");
    session.start();
    expect(session.snapshot().events.map((event) => event.type)).toEqual([
      "permission_requested",
      "permission_granted",
      "started",
    ]);
  });
});
