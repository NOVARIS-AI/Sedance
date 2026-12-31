import { describe, expect, it, vi } from "vitest";
import { createPhysicalOverlaySink, mapWindowBoundsToScreen } from "./overlay-host.js";

const geometry = {
  screenX: 100, screenY: 50, logicalWidth: 800, logicalHeight: 600,
  physicalWidth: 1600, physicalHeight: 1200, displayId: "display-1", observationId: "obs-1",
};

describe("mapWindowBoundsToScreen", () => {
  it("maps logical window coordinates using independent display scale factors", () => {
    expect(mapWindowBoundsToScreen({ x: 10, y: 20, width: 100, height: 50 }, geometry))
      .toEqual({ x: 120, y: 90, width: 200, height: 100 });
  });

  it("clips partially out-of-window annotations", () => {
    expect(mapWindowBoundsToScreen({ x: -10, y: 10, width: 30, height: 20 }, geometry))
      .toEqual({ x: 100, y: 70, width: 40, height: 40 });
  });

  it("rejects invalid dimensions and annotations outside the window", () => {
    expect(() => mapWindowBoundsToScreen({ x: 0, y: 0, width: 0, height: 1 }, geometry)).toThrow();
    expect(() => mapWindowBoundsToScreen({ x: 900, y: 0, width: 10, height: 10 }, geometry)).toThrow();
  });
});

describe("createPhysicalOverlaySink", () => {
  it("forwards text and mapped annotations with current display identity", async () => {
    const sink = vi.fn();
    const forward = createPhysicalOverlaySink({ getCurrentGeometry: () => geometry, sink });
    await forward({ kind: "text", text: "Working" });
    await forward({ kind: "circle", bounds: { x: 5, y: 5, width: 20, height: 20 }, label: "Target", observationId: "obs-1" });
    expect(sink).toHaveBeenNthCalledWith(1, {
      kind: "text", text: "Working", displayId: "display-1", observationId: "obs-1",
    });
    expect(sink).toHaveBeenNthCalledWith(2, {
      kind: "circle", bounds: { x: 110, y: 60, width: 40, height: 40 },
      label: "Target", displayId: "display-1", observationId: "obs-1",
    });
  });

  it("drops annotations from an older observation instead of drawing on the latest frame", async () => {
    const sink = vi.fn();
    const forward = createPhysicalOverlaySink({ getCurrentGeometry: () => geometry, sink });
    await forward({
      kind: "circle",
      bounds: { x: 5, y: 5, width: 20, height: 20 },
      observationId: "obs-stale",
    });
    expect(sink).not.toHaveBeenCalled();
  });

  it("fails closed when host geometry is unavailable", async () => {
    const sink = vi.fn();
    const forward = createPhysicalOverlaySink({ getCurrentGeometry: () => undefined, sink });
    await forward({ kind: "circle", bounds: { x: 0, y: 0, width: 10, height: 10 } });
    expect(sink).not.toHaveBeenCalled();
  });
});
