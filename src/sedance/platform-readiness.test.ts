import { describe, expect, it } from "vitest";
import { evaluatePlatformReadiness } from "./platform-readiness.js";

const base = {
  appInstalled: true,
  hostConnected: true,
  userConsented: true,
  screenAccessGranted: true,
  controlAccessGranted: true,
};

describe("Sedance platform readiness", () => {
  it("allows Android only after pairing and all explicit permission gates", () => {
    expect(evaluatePlatformReadiness({ ...base, platform: "android", pairedDevice: true }))
      .toEqual({ ready: true, platform: "android", blockers: [] });
    expect(evaluatePlatformReadiness({ ...base, platform: "android", pairedDevice: false }).blockers)
      .toContain("android-device-not-paired");
  });

  it("requires a selected desktop window", () => {
    expect(evaluatePlatformReadiness({ ...base, platform: "desktop", selectedWindow: "window-1" }).ready)
      .toBe(true);
    expect(evaluatePlatformReadiness({ ...base, platform: "desktop", selectedWindow: " " }).blockers)
      .toContain("desktop-window-not-selected");
  });

  it("fails closed when consent or OS permissions are missing", () => {
    const result = evaluatePlatformReadiness({
      ...base, platform: "desktop", selectedWindow: "window-1",
      userConsented: false, screenAccessGranted: false, controlAccessGranted: false,
    });
    expect(result.ready).toBe(false);
    expect(result.blockers).toEqual([
      "user-consent-required", "screen-access-required", "control-access-required",
    ]);
  });
});
