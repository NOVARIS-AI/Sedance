import type { Scene } from "./scene.js";

const CLIENT = String.raw`
const NS = "http://www.w3.org/2000/svg";
const svg = document.getElementById("board");
if (scene.items.some((item) => item.kind === "model3d")) {
  const loader = document.createElement("script");
  loader.type = "module";
  loader.src = "/vendor/model-viewer-4.0.0.min.js";
  loader.onerror = () => {
    const fallback = document.createElement("script");
    fallback.type = "module";
    fallback.src = "https://ajax.googleapis.com/ajax/libs/model-viewer/4.0.0/model-viewer.min.js";
    document.head.appendChild(fallback);
  };
  document.head.appendChild(loader);
}
const view = { x: 0, y: 0, k: 1 };
let selected = null, drag = null;
const undoStack = [];
const byId = (id) => scene.items.find((i) => i.id === id);
const el = (tag, attrs, parent, text) => {
  const node = document.createElementNS(NS, tag);
  for (const key in attrs) node.setAttribute(key, attrs[key]);
  if (text !== undefined) node.textContent = text;
  parent.appendChild(node);
  return node;
};
const centre = (s) => [s.x + s.width / 2, s.y + s.height / 2];
function draw() {
  svg.replaceChildren();
  const defs = el("defs", {}, svg);
  const marker = el("marker", { id: "tip", viewBox: "0 0 10 10", refX: 9, refY: 5, markerWidth: 8, markerHeight: 8, orient: "auto" }, defs);
  el("path", { d: "M0 0L10 5L0 10z", class: "tip" }, marker);
  const root = el("g", { transform: "translate(" + view.x + " " + view.y + ") scale(" + view.k + ")" }, svg);
  for (const a of scene.items.filter((i) => i.kind === "arrow")) {
    const from = byId(a.from), to = byId(a.to);
    const [x1, y1] = centre(from), [x2, y2] = centre(to);
    const dx = x2 - x1, dy = y2 - y1;
    // Start and end on the shape borders so the line does not cross labels.
    const edge = (shape) => Math.min(shape.width / 2 / Math.abs(dx || 1e-6), shape.height / 2 / Math.abs(dy || 1e-6), 0.5);
    const s = edge(from), t = edge(to);
    el("line", { x1: x1 + dx * s, y1: y1 + dy * s, x2: x2 - dx * t, y2: y2 - dy * t, class: "arrow", "marker-end": "url(#tip)" }, root);
  }
  for (const s of scene.items.filter((i) => i.kind !== "arrow")) {
    const g = el("g", { "data-id": s.id, class: s.id === selected ? "item selected" : "item" }, root);
    if (s.kind === "model3d") {
      el("rect", { x: s.x, y: s.y, width: s.width, height: s.height, rx: 10, class: "shape model-shell" }, g);
      el("text", { x: s.x + s.width / 2, y: s.y + 17, class: "model-title" }, g, s.label || "3D model");
      const frame = el("foreignObject", {
        x: s.x + 4, y: s.y + 26, width: Math.max(40, s.width - 8), height: Math.max(40, s.height - 30)
      }, g);
      const host = document.createElement("div");
      host.setAttribute("class", "model-host");
      host.style.cssText = "display:flex;flex-direction:column;width:100%;height:100%;overflow:hidden;border-radius:8px";
      const viewer = document.createElement("model-viewer");
      const animationList = Array.isArray(s.animationUrls) ? s.animationUrls : [];
      viewer.setAttribute("src", animationList[0]?.modelUrl || s.modelUrl || "");
      viewer.setAttribute("camera-controls", "");
      viewer.setAttribute("loading", "lazy");
      viewer.setAttribute("shadow-intensity", "1");
      viewer.setAttribute("interaction-prompt", "none");
      if (s.animation) viewer.setAttribute("autoplay", "");
      if (s.assetPath) viewer.setAttribute("data-saved-asset", s.assetPath);
      viewer.setAttribute("alt", s.label || "Generated 3D model");
      if (animationList.length) viewer.setAttribute("autoplay", "");
      viewer.style.cssText = "display:block;flex:1;min-height:0;width:100%;background:transparent";
      viewer.textContent = "Loading 3D preview…";
      host.appendChild(viewer);
      if (animationList.length > 1) {
        const selector = document.createElement("select");
        selector.setAttribute("aria-label", "Character animation");
        selector.style.cssText = "width:100%;min-height:28px;background:Canvas;color:CanvasText;border:1px solid #8888;border-radius:6px";
        animationList.forEach((animation, index) => {
          const option = document.createElement("option");
          option.value = animation.modelUrl;
          option.textContent = animation.name || "Animation " + (index + 1);
          selector.appendChild(option);
        });
        selector.addEventListener("change", () => {
          viewer.setAttribute("src", selector.value);
          viewer.setAttribute("autoplay", "");
        });
        host.appendChild(selector);
      }
      frame.appendChild(host);
    } else if (s.kind === "ellipse") el("ellipse", { cx: s.x + s.width / 2, cy: s.y + s.height / 2, rx: s.width / 2, ry: s.height / 2, class: "shape" }, g);
    else el("rect", { x: s.x, y: s.y, width: s.width, height: s.height, rx: 10, class: s.kind === "text" ? "plain" : "shape" }, g);
    if (s.kind === "bars") {
      const max = Math.max(1, ...s.data.map((d) => d.value)), slot = s.width / s.data.length;
      s.data.forEach((d, n) => {
        const h = (d.value / max) * (s.height - 44);
        el("rect", { x: s.x + n * slot + slot * 0.15, y: s.y + s.height - 20 - h, width: slot * 0.7, height: h, class: "bar" }, g);
        el("text", { x: s.x + n * slot + slot / 2, y: s.y + s.height - 6, class: "small" }, g, d.label);
      });
    }
    if (s.label && s.kind !== "model3d") el("text", { x: s.x + s.width / 2, y: s.kind === "bars" ? s.y + 16 : s.y + s.height / 2 + 5 }, g, s.label);
    if (s.id === selected) el("circle", { cx: s.x + s.width, cy: s.y + s.height, r: 9 / view.k, class: "handle", "data-resize": s.id }, g);
  }
}
const remember = () => undoStack.push(JSON.stringify(scene));
const zoom = (factor, x, y) => {
  const k = Math.min(4, Math.max(0.2, view.k * factor));
  view.x = x - ((x - view.x) * k) / view.k;
  view.y = y - ((y - view.y) * k) / view.k;
  view.k = k;
  draw();
};
const pointers = new Map();
svg.addEventListener("pointerdown", (e) => {
  if (e.target.closest?.("model-viewer")) return;
  pointers.set(e.pointerId, [e.clientX, e.clientY]);
  // Redrawing removes the touched node, so keep the pointer on the board itself.
  svg.setPointerCapture(e.pointerId);
  if (pointers.size > 1) { drag = null; return; }
  const handle = e.target.dataset.resize;
  const id = handle || (e.target.closest("[data-id]") || {}).dataset?.id;
  selected = id || null;
  drag = { x: e.clientX, y: e.clientY, mode: handle ? "resize" : id ? "move" : "pan", saved: false };
  draw();
});
svg.addEventListener("pointermove", (e) => {
  if (!pointers.has(e.pointerId)) return;
  if (pointers.size === 2) {
    const other = [...pointers].find(([id]) => id !== e.pointerId)[1];
    const prev = pointers.get(e.pointerId);
    const before = Math.hypot(prev[0] - other[0], prev[1] - other[1]);
    const after = Math.hypot(e.clientX - other[0], e.clientY - other[1]);
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (before > 0) zoom(after / before, (e.clientX + other[0]) / 2, (e.clientY + other[1]) / 2);
    return;
  }
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (!dx && !dy) return;
  drag.x = e.clientX; drag.y = e.clientY;
  if (drag.mode === "pan") { view.x += dx; view.y += dy; }
  else {
    if (!drag.saved) { remember(); drag.saved = true; }
    const s = byId(selected);
    if (drag.mode === "move") { s.x += dx / view.k; s.y += dy / view.k; }
    else { s.width = Math.max(30, s.width + dx / view.k); s.height = Math.max(30, s.height + dy / view.k); }
  }
  draw();
});
const lift = (e) => { pointers.delete(e.pointerId); drag = null; };
addEventListener("pointerup", lift);
addEventListener("pointercancel", lift);
svg.addEventListener("wheel", (e) => { if (e.target.closest?.("model-viewer")) return; e.preventDefault(); zoom(e.deltaY < 0 ? 1.1 : 1 / 1.1, e.clientX, e.clientY); }, { passive: false });
const field = document.getElementById("label");
document.getElementById("edit").onclick = () => {
  const s = selected && byId(selected);
  if (!s || s.kind === "arrow") return;
  remember();
  s.label = field.value;
  draw();
};
document.getElementById("remove").onclick = () => {
  if (!selected) return;
  remember();
  scene.items = scene.items.filter((i) => i.id !== selected && i.from !== selected && i.to !== selected);
  selected = null;
  draw();
};
document.getElementById("undo").onclick = () => {
  if (undoStack.length) { scene = JSON.parse(undoStack.pop()); selected = null; draw(); }
};
draw();
`;

/** Markup for hosts that supply the surrounding document, such as inline chat widgets. */
export function renderBoardFragment(scene: Scene): string {
  // Escaping "<" keeps labels from closing the script element.
  const data = JSON.stringify(scene).replaceAll("<", "\\u003c");
  return `<style>
#board{display:block;width:100%;height:480px;touch-action:none;cursor:grab}
#board .model-title{font-size:12px;font-weight:600}#board .model-host{width:100%;height:100%;overflow:hidden;border-radius:8px}#board model-viewer{--poster-color:transparent}
.shape{fill:rgba(90,120,255,.14);stroke:#5a78ff;stroke-width:2}
.plain{fill:transparent}.selected .shape,.selected .plain{stroke:#ff8a3d;stroke-width:3}
.bar{fill:#5a78ff}.arrow{stroke:#8a8f98;stroke-width:2}.tip{fill:#8a8f98}.handle{fill:#ff8a3d;cursor:nwse-resize}
#board text{fill:var(--text,CanvasText);text-anchor:middle;user-select:none;pointer-events:none}#board .small{font-size:11px}
.tools{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;padding:8px}
.tools button,.tools input{padding:8px 14px;border-radius:999px;border:1px solid #8884;background:var(--card,Canvas);color:var(--text,CanvasText)}
.tools input{min-width:0;width:10em}
</style>
<svg id="board" aria-label="Whiteboard"></svg>
<div class="tools"><input id="label" aria-label="New label" placeholder="New label"><button id="edit">Rename</button><button id="remove">Delete</button><button id="undo">Undo</button></div>
<script>let scene = ${data};${CLIENT}</script>`;
}

/** Self-contained interactive board: drag, resize, pan, zoom, relabel, delete, undo. */
export function renderBoardPage(scene: Scene): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Sedance Whiteboard</title>
<style>html,body{margin:0;background:transparent;color-scheme:light dark;font:14px system-ui,sans-serif}</style>
</head><body>
${renderBoardFragment(scene)}
</body></html>`;
}
