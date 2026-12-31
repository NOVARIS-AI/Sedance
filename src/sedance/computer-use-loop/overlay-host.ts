import type { OverlayMessage, OverlaySink } from "./overlay.js";

/**
 * Host-neutral bridge for native overlay implementations.
 * Coordinates are expressed in the observed window's logical client space and
 * mapped to physical screen pixels by the host-supplied geometry.
 */
export type OverlayWindowGeometry = {
  screenX: number;
  screenY: number;
  logicalWidth: number;
  logicalHeight: number;
  physicalWidth: number;
  physicalHeight: number;
  displayId: string;
  observationId: string;
};

export type PhysicalOverlayMessage =
  | { kind: "text"; text: string; displayId: string; observationId: string }
  | { kind: "circle"; bounds: { x: number; y: number; width: number; height: number }; label?: string; displayId: string; observationId: string }
  | { kind: "clear"; displayId?: string; observationId?: string };

export type PhysicalOverlaySink = (message: PhysicalOverlayMessage) => void | Promise<void>;

function finite(value: number): boolean {
  return Number.isFinite(value);
}

export function mapWindowBoundsToScreen(
  bounds: { x: number; y: number; width: number; height: number },
  geometry: OverlayWindowGeometry,
): { x: number; y: number; width: number; height: number } {
  const values = [bounds.x, bounds.y, bounds.width, bounds.height, geometry.screenX,
    geometry.screenY, geometry.logicalWidth, geometry.logicalHeight,
    geometry.physicalWidth, geometry.physicalHeight];
  if (!values.every(finite) || geometry.logicalWidth <= 0 || geometry.logicalHeight <= 0 ||
      geometry.physicalWidth <= 0 || geometry.physicalHeight <= 0 ||
      bounds.width <= 0 || bounds.height <= 0) {
    throw new Error("Overlay geometry and bounds must be finite positive dimensions.");
  }
  const scaleX = geometry.physicalWidth / geometry.logicalWidth;
  const scaleY = geometry.physicalHeight / geometry.logicalHeight;
  const left = Math.max(0, bounds.x);
  const top = Math.max(0, bounds.y);
  const right = Math.min(geometry.logicalWidth, bounds.x + bounds.width);
  const bottom = Math.min(geometry.logicalHeight, bounds.y + bounds.height);
  if (right <= left || bottom <= top) {
    throw new Error("Annotation bounds do not intersect the observed window.");
  }
  return {
    x: Math.round(geometry.screenX + left * scaleX),
    y: Math.round(geometry.screenY + top * scaleY),
    width: Math.max(1, Math.round((right - left) * scaleX)),
    height: Math.max(1, Math.round((bottom - top) * scaleY)),
  };
}

/**
 * Binds annotations to the exact observation that produced their coordinates.
 * Hosts must publish geometry for the current frame; stale annotations are
 * dropped rather than being drawn over a different screen state.
 */
export function createPhysicalOverlaySink(options: {
  getCurrentGeometry: () => OverlayWindowGeometry | undefined;
  sink: PhysicalOverlaySink;
}): OverlaySink {
  return async (message: OverlayMessage) => {
    if (message.kind === "clear") {
      await options.sink({ kind: "clear" });
      return;
    }
    const geometry = options.getCurrentGeometry();
    if (!geometry) return;
    if (message.kind === "text") {
      await options.sink({ kind: "text", text: message.text, displayId: geometry.displayId, observationId: geometry.observationId });
      return;
    }
    if (message.observationId && message.observationId !== geometry.observationId) {
      return;
    }
    try {
      await options.sink({
        kind: "circle",
        bounds: mapWindowBoundsToScreen(message.bounds, geometry),
        ...(message.label ? { label: message.label } : {}),
        displayId: geometry.displayId,
        observationId: geometry.observationId,
      });
    } catch {
      // Invalid or out-of-window annotations are intentionally not rendered.
    }
  };
}
