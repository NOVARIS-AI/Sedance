import { isArialModelMediaUrl } from "../../media/arial-model-url.js";
export type Shape = {
  id: string;
  kind: "rect" | "ellipse" | "text" | "bars" | "model3d";
  x: number;
  y: number;
  width: number;
  height: number;
  label?: string;
  data?: { label: string; value: number }[];
  modelUrl?: string;
  provider?: "tripo";
  taskId?: string;
  assetPath?: string;
  animation?: string;
  rigTaskId?: string;
  rigType?: string;
  animationUrls?: { name: string; modelUrl: string; assetPath?: string }[];
};
export type Connector = { id: string; kind: "arrow"; from: string; to: string };
export type Item = Shape | Connector;
export type Scene = { items: Item[] };

export type SceneOp =
  | { op: "add"; item: Item }
  | { op: "update"; id: string; patch: Partial<Omit<Shape, "id" | "kind">> }
  | { op: "remove"; id: string };

const KINDS = new Set(["rect", "ellipse", "text", "bars", "model3d", "arrow"]);
const MAX_ITEMS = 500;

function checkShape(shape: Shape): void {
  if (shape.label !== undefined && typeof shape.label !== "string") {
    throw new Error(`${shape.id}: label must be text`);
  }
  if (
    ![shape.x, shape.y, shape.width, shape.height].every(Number.isFinite) ||
    shape.width <= 0 ||
    shape.height <= 0
  ) {
    throw new Error(`${shape.id}: position and size must be finite and positive`);
  }
  if (shape.kind === "model3d") {
    if (shape.provider !== "tripo" || typeof shape.modelUrl !== "string" || shape.modelUrl.length > 4096) {
      throw new Error(`${shape.id}: model3d needs a Tripo model URL`);
    }
    const isLocalArialAsset = isArialModelMediaUrl(shape.modelUrl);
    let modelUrl: URL | undefined;
    if (!isLocalArialAsset) {
      try { modelUrl = new URL(shape.modelUrl); }
      catch { throw new Error(`${shape.id}: model URL must be valid`); }
      if (modelUrl.protocol !== "https:" || modelUrl.username || modelUrl.password) {
        throw new Error(`${shape.id}: model URL must use HTTPS or an authenticated local Arial asset URL`);
      }
    }
    if (typeof shape.taskId !== "string" || !shape.taskId) {
      throw new Error(`${shape.id}: model3d needs a generation task ID`);
    }
    if (shape.assetPath !== undefined &&
        (typeof shape.assetPath !== "string" || shape.assetPath.length > 4096 || !shape.assetPath.startsWith("/"))) {
      throw new Error(`${shape.id}: saved asset path must be an absolute local path`);
    }
    if (shape.rigTaskId !== undefined && (typeof shape.rigTaskId !== "string" || shape.rigTaskId.length > 256)) {
      throw new Error(`${shape.id}: rig task ID is invalid`);
    }
    if (shape.rigType !== undefined && (typeof shape.rigType !== "string" || shape.rigType.length > 32)) {
      throw new Error(`${shape.id}: rig type is invalid`);
    }
    if (shape.animation !== undefined && (typeof shape.animation !== "string" || shape.animation.length > 80)) {
      throw new Error(`${shape.id}: invalid animation name`);
    }
    if (shape.animationUrls !== undefined) {
      if (!Array.isArray(shape.animationUrls) || shape.animationUrls.length > 5) {
        throw new Error(`${shape.id}: animation list must contain at most five entries`);
      }
      for (const animation of shape.animationUrls) {
        if (!animation || typeof animation.name !== "string" || animation.name.length > 64 ||
            typeof animation.modelUrl !== "string" || animation.modelUrl.length > 4096 ||
            (animation.assetPath !== undefined &&
              (typeof animation.assetPath !== "string" || animation.assetPath.length > 4096 || !animation.assetPath.startsWith("/")))) {
          throw new Error(`${shape.id}: animation entry is invalid`);
        }
        if (!isArialModelMediaUrl(animation.modelUrl)) {
          let animationUrl: URL;
          try { animationUrl = new URL(animation.modelUrl); }
          catch { throw new Error(`${shape.id}: animation URL must be valid`); }
          if (animationUrl.protocol !== "https:" || animationUrl.username || animationUrl.password) {
            throw new Error(`${shape.id}: animation URL must use HTTPS or an authenticated local Arial asset URL`);
          }
        }
      }
    }
  }
  if (
    shape.kind === "bars" &&
    !(shape.data?.length && shape.data.every((d) => Number.isFinite(d.value) && d.value >= 0))
  ) {
    throw new Error(`${shape.id}: bars need non-negative numeric data`);
  }
}

/** Returns a new scene; the old one stays valid for undo. */
export function applyOp(scene: Scene, op: SceneOp): Scene {
  if (op.op === "add") {
    const { item } = op;
    if (!KINDS.has(item.kind) || !item.id || scene.items.some((other) => other.id === item.id)) {
      throw new Error(`cannot add "${item.id}": unknown kind or duplicate id`);
    }
    if (scene.items.length >= MAX_ITEMS) {
      throw new Error("whiteboard is full");
    }
    if (item.kind === "arrow") {
      const shapeIds = new Set(
        scene.items.filter((other) => other.kind !== "arrow").map((other) => other.id),
      );
      if (!shapeIds.has(item.from) || !shapeIds.has(item.to)) {
        throw new Error(`${item.id}: arrow must connect two shapes`);
      }
    } else {
      checkShape(item);
    }
    return { items: [...scene.items, item] };
  }
  if (op.op !== "update" && op.op !== "remove") {
    throw new Error("op must be add, update or remove");
  }
  const target = scene.items.find((item) => item.id === op.id);
  if (!target) {
    throw new Error(`no item "${op.id}"`);
  }
  if (op.op === "remove") {
    return {
      items: scene.items.filter(
        (item) =>
          item.id !== op.id &&
          !(item.kind === "arrow" && (item.from === op.id || item.to === op.id)),
      ),
    };
  }
  if (target.kind === "arrow") {
    throw new Error("arrows follow their shapes and cannot be edited");
  }
  const next: Shape = { ...target, ...op.patch, id: target.id, kind: target.kind };
  checkShape(next);
  return { items: scene.items.map((item) => (item.id === op.id ? next : item)) };
}

export function createBoard(initial: Scene = { items: [] }) {
  let scene = initial;
  const past: Scene[] = [];
  return {
    get scene() {
      return scene;
    },
    apply(ops: readonly SceneOp[]): Scene {
      // All or nothing: an invalid op leaves the board unchanged.
      const next = ops.reduce(applyOp, scene);
      past.push(scene);
      scene = next;
      return scene;
    },
    undo(): Scene {
      scene = past.pop() ?? scene;
      return scene;
    },
  };
}
