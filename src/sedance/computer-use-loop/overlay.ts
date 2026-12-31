import type { ComputerAction, Observation } from "./types.js";

export type OverlayMessage =
  | { kind: "text"; text: string }
  | {
      kind: "circle";
      bounds: { x: number; y: number; width: number; height: number };
      label?: string;
      /** Source observation used to locate this target. */
      observationId?: string;
    }
  | { kind: "clear" };

export type OverlaySink = (message: OverlayMessage) => void | Promise<void>;

export function createOverlayAnnotator(sink: OverlaySink) {
  return {
    say: (text: string) => sink({ kind: "text", text }),
    clear: () => sink({ kind: "clear" }),
    async pointAt(action: ComputerAction, observation: Observation): Promise<boolean> {
      const ref = "ref" in action ? action.ref : undefined;
      const target = observation.elements.find((element) => element.ref === ref);
      if (!target?.bounds) {
        return false;
      }
      await sink({
        kind: "circle",
        bounds: target.bounds,
        label: target.label,
        observationId: observation.id,
      });
      return true;
    },
  };
}
