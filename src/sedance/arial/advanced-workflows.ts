import { saveMediaBuffer, type SavedMedia } from "../../media/store.js";

const API = "https://openapi.tripo3d.ai/v3";
const IMAGE_LIMIT = 20 * 1024 * 1024;
const MODEL_LIMIT = 150 * 1024 * 1024;
const ANIMATIONS = new Set([
  "preset:idle", "preset:walk", "preset:run", "preset:jump", "preset:turn",
  "preset:wave_goodbye_01", "preset:greet_01", "preset:clap", "preset:cheer",
  "preset:quadruped:walk", "preset:hexapod:walk", "preset:octopod:walk",
  "preset:serpentine:march", "preset:aquatic:march",
]);
type Envelope<T> = { code?: number; data?: T; message?: string; suggestion?: string };
type Task = { task_id?: string; status?: string; output?: Record<string, unknown>; message?: string };
type View = "front" | "left" | "back" | "right";
type RigType = "biped" | "quadruped" | "hexapod" | "octopod" | "avian" | "serpentine" | "aquatic" | "others";

function apiKey(value?: string) {
  const key = value ?? process.env.TRIPO_API_KEY;
  if (!key?.trim()) throw new Error("Set TRIPO_API_KEY as a server-side Sedance secret.");
  return key.trim();
}
function httpsUrl(value: unknown): string {
  if (typeof value !== "string" || value.length > 4096) throw new Error("Tripo returned an invalid asset URL.");
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password) throw new Error("Asset URL must use HTTPS.");
  return url.toString();
}
async function envelope<T>(response: Response): Promise<T> {
  let body: Envelope<T>;
  try { body = await response.json() as Envelope<T>; } catch { throw new Error("Tripo returned unreadable JSON."); }
  if (!response.ok || body.code !== 0 || !body.data) {
    throw new Error((body.message ?? "Tripo request failed.") + (body.suggestion ? " " + body.suggestion : ""));
  }
  return body.data;
}
async function postTask(endpoint: string, body: Record<string, unknown>, key: string, signal?: AbortSignal, fetcher: typeof fetch = fetch) {
  const response = await fetcher(API + endpoint, {
    method: "POST",
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  const data = await envelope<{ task_id?: string }>(response);
  if (!data.task_id) throw new Error("Tripo did not return a task ID.");
  return data.task_id;
}
async function waitTask(taskId: string, key: string, signal?: AbortSignal, fetcher: typeof fetch = fetch): Promise<Task> {
  const deadline = Date.now() + 180_000;
  while (Date.now() < deadline) {
    signal?.throwIfAborted();
    const response = await fetcher(API + "/tasks/" + encodeURIComponent(taskId), {
      headers: { Authorization: "Bearer " + key }, signal,
    });
    const task = await envelope<Task>(response);
    if (task.status === "success") return task;
    if (["failed", "cancelled", "banned", "expired"].includes(task.status ?? "")) {
      throw new Error(task.message || "Tripo task " + task.status + ".");
    }
    if (task.status !== "queued" && task.status !== "running") throw new Error("Unknown Tripo task status.");
    await new Promise<void>((resolve, reject) => {
      let onAbort: (() => void) | undefined;
      const timer = setTimeout(() => {
        if (onAbort) signal?.removeEventListener("abort", onAbort);
        resolve();
      }, 2000);
      onAbort = () => {
        clearTimeout(timer);
        if (onAbort) signal?.removeEventListener("abort", onAbort);
        reject(signal?.reason ?? new Error("Tripo task cancelled."));
      };
      signal?.addEventListener("abort", onAbort, { once: true });
    });
  }
  throw new Error("Tripo task timed out; it may still be processing.");
}
function refValue(ref: { url?: string; fileToken?: string }) {
  if (ref.fileToken?.trim()) return ref.fileToken.trim();
  if (ref.url) return httpsUrl(ref.url);
  throw new Error("Reference requires an HTTPS URL or Tripo file token.");
}

export async function uploadArialReference(options: {
  bytes: Uint8Array; mimeType: "image/png" | "image/jpeg" | "image/webp"; filename: string;
  apiKey?: string; signal?: AbortSignal; fetchImpl?: typeof fetch;
}): Promise<string> {
  if (!options.bytes.byteLength || options.bytes.byteLength > IMAGE_LIMIT) throw new Error("Reference images must be 1 byte to 20 MB.");
  const key = apiKey(options.apiKey);
  const form = new FormData();
  form.append("file", new Blob([options.bytes], { type: options.mimeType }), options.filename);
  const response = await (options.fetchImpl ?? fetch)(API + "/files", {
    method: "POST", headers: { Authorization: "Bearer " + key }, body: form, signal: options.signal,
  });
  const data = await envelope<{ file_token?: string }>(response);
  if (!data.file_token) throw new Error("Tripo did not return a file token.");
  return data.file_token;
}

export async function generateArialImage(options: {
  image: { url?: string; fileToken?: string }; prompt?: string; model?: string;
  apiKey?: string; signal?: AbortSignal; fetchImpl?: typeof fetch;
}) {
  const key = apiKey(options.apiKey);
  const taskId = await postTask("/generation/image-to-model", {
    input: refValue(options.image),
    ...(options.prompt?.trim() ? { prompt: options.prompt.trim().slice(0, 2000) } : {}),
    model: options.model ?? process.env.TRIPO_MODEL ?? "v3.5-20261108",
    texture: true, pbr: true,
  }, key, options.signal, options.fetchImpl);
  const task = await waitTask(taskId, key, options.signal, options.fetchImpl);
  return { provider: "tripo" as const, taskId, modelUrl: httpsUrl(task.output?.model_url) };
}

export async function generateArialMultiview(options: {
  views: Partial<Record<View, { url?: string; fileToken?: string }>>;
  prompt?: string; model?: string; apiKey?: string; signal?: AbortSignal; fetchImpl?: typeof fetch;
}) {
  if (!options.views.front || Object.keys(options.views).length < 2) {
    throw new Error("Multi-view needs a front image and at least one other angle.");
  }
  const inputs = (["front", "left", "back", "right"] as const)
    .filter((angle) => options.views[angle])
    .map((angle) => ({ [angle]: refValue(options.views[angle]!) }));
  const key = apiKey(options.apiKey);
  const taskId = await postTask("/generation/multiview-to-model", {
    inputs, model: options.model ?? process.env.TRIPO_MODEL ?? "v3.5-20261108",
    texture: true, pbr: true,
    ...(options.prompt?.trim() ? { prompt: options.prompt.trim().slice(0, 2000) } : {}),
  }, key, options.signal, options.fetchImpl);
  const task = await waitTask(taskId, key, options.signal, options.fetchImpl);
  return { provider: "tripo" as const, taskId, modelUrl: httpsUrl(task.output?.model_url) };
}

export async function rigAndAnimateArial(options: {
  taskId: string; rigType?: RigType; animation?: string; apiKey?: string; signal?: AbortSignal; fetchImpl?: typeof fetch;
}) {
  const key = apiKey(options.apiKey);
  const checkId = await postTask("/animations/rig-check", { input: options.taskId }, key, options.signal, options.fetchImpl);
  const check = await waitTask(checkId, key, options.signal, options.fetchImpl);
  if (check.output?.riggable !== true) throw new Error("This model cannot be auto-rigged.");
  const rigType = options.rigType ?? (check.output?.rig_type as RigType | undefined) ?? "biped";
  const rigId = await postTask("/animations/rig", {
    input: options.taskId,
    model: rigType === "biped" ? "v3.0-20260909" : "v2.5-20260210",
    rig_type: rigType,
    spec: rigType === "biped" ? "mixamo" : "tripo",
    out_format: "glb",
  }, key, options.signal, options.fetchImpl);
  await waitTask(rigId, key, options.signal, options.fetchImpl);
  const animation = options.animation ?? "preset:idle";
  if (!ANIMATIONS.has(animation)) throw new Error("Unsupported animation preset.");
  const animationId = await postTask("/animations/retarget", {
    input: rigId, animation, out_format: "glb", animate_in_place: true,
  }, key, options.signal, options.fetchImpl);
  const animated = await waitTask(animationId, key, options.signal, options.fetchImpl);
  return { provider: "tripo" as const, taskId: animationId, modelUrl: httpsUrl(animated.output?.model_url), rigged: true, animation };
}

export async function rigAndAnimateArialSet(options: {
  taskId: string;
  rigType?: RigType;
  animations?: string[];
  apiKey?: string;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}) {
  const key = apiKey(options.apiKey);
  const checkId = await postTask("/animations/rig-check", { input: options.taskId }, key, options.signal, options.fetchImpl);
  const check = await waitTask(checkId, key, options.signal, options.fetchImpl);
  if (check.output?.riggable !== true) throw new Error("This model cannot be auto-rigged.");
  const rigType = options.rigType ?? (check.output?.rig_type as RigType | undefined) ?? "biped";
  const rigTaskId = await postTask("/animations/rig", {
    input: options.taskId,
    model: rigType === "biped" ? "v3.0-20260909" : "v2.5-20260210",
    rig_type: rigType,
    spec: rigType === "biped" ? "mixamo" : "tripo",
    out_format: "glb",
  }, key, options.signal, options.fetchImpl);
  const rigged = await waitTask(rigTaskId, key, options.signal, options.fetchImpl);
  const requested = options.animations?.length ? options.animations : ["preset:idle"];
  if (requested.length > 5 || requested.some((animation) => !ANIMATIONS.has(animation))) {
    throw new Error("Choose up to five supported animation presets.");
  }
  const animations: Array<{ name: string; taskId: string; modelUrl: string }> = [];
  for (const animation of [...new Set(requested)]) {
    const taskId = await postTask("/animations/retarget", {
      input: rigTaskId, animation, out_format: "glb", animate_in_place: true,
    }, key, options.signal, options.fetchImpl);
    const result = await waitTask(taskId, key, options.signal, options.fetchImpl);
    animations.push({ name: animation, taskId, modelUrl: httpsUrl(result.output?.model_url) });
  }
  const riggedUrl = rigged.output?.model_url;
  return {
    provider: "tripo" as const,
    taskId: animations[0]?.taskId ?? rigTaskId,
    rigTaskId,
    rigType,
    ...(riggedUrl ? { riggedModelUrl: httpsUrl(riggedUrl) } : {}),
    animations,
    rigged: true,
  };
}

export async function persistArialGlb(options: {
  modelUrl: string; signal?: AbortSignal; fetchImpl?: typeof fetch;
}): Promise<SavedMedia> {
  const url = new URL(httpsUrl(options.modelUrl));
  if (url.hostname !== "tripo3d.ai" && !url.hostname.endsWith(".tripo3d.ai")) {
    throw new Error("Refusing to persist an asset from an untrusted host.");
  }
  const response = await (options.fetchImpl ?? fetch)(url.toString(), { redirect: "error", signal: options.signal });
  if (!response.ok || !response.body) throw new Error("Could not download the generated GLB.");
  const declared = Number(response.headers.get("content-length") ?? 0);
  if (declared > MODEL_LIMIT) throw new Error("GLB exceeds the 150 MB asset limit.");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      options.signal?.throwIfAborted();
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > MODEL_LIMIT) throw new Error("GLB exceeds the 150 MB asset limit.");
        chunks.push(value);
      }
    }
  } finally { reader.releaseLock(); }
  const buffer = Buffer.concat(chunks.map((part) => Buffer.from(part)), total);
  if (buffer.length < 4 || buffer.subarray(0, 4).toString("ascii") !== "glTF") {
    throw new Error("Downloaded asset is not a valid binary GLB.");
  }
  return saveMediaBuffer(buffer, "model/gltf-binary", "arial-models", MODEL_LIMIT, "sedance-model.glb");
}
