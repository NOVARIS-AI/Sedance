export type TripoModelResult = {
  provider: "tripo";
  taskId: string;
  modelUrl: string;
};

type TripoEnvelope<T> = {
  code?: number;
  data?: T;
  message?: string;
  suggestion?: string;
};

type TripoTask = {
  task_id?: string;
  status?: "queued" | "running" | "success" | "failed" | "cancelled" | string;
  output?: { model_url?: string };
  message?: string;
};

const API_BASE = "https://openapi.tripo3d.ai/v3";
const DEFAULT_MODEL = "v3.5-20261108";
const MAX_PROMPT_LENGTH = 2000;

function readHttpsModelUrl(value: unknown): string {
  if (typeof value !== "string" || value.length > 4096) {
    throw new Error("Tripo returned no usable GLB model URL.");
  }
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error("Tripo returned an invalid model URL.");
  }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password) {
    throw new Error("Tripo returned a model URL that is not safe to preview.");
  }
  return parsed.toString();
}

async function readEnvelope<T>(response: Response): Promise<T> {
  let body: TripoEnvelope<T>;
  try {
    body = (await response.json()) as TripoEnvelope<T>;
  } catch {
    throw new Error("Tripo returned an unreadable response.");
  }
  if (!response.ok || body.code !== 0 || !body.data) {
    const message = typeof body.message === "string" ? body.message : "Tripo request failed.";
    const suggestion = typeof body.suggestion === "string" ? " " + body.suggestion : "";
    throw new Error(message + suggestion);
  }
  return body.data;
}

export async function generateTripoTextModel(options: {
  prompt: string;
  apiKey?: string;
  model?: string;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
  pollIntervalMs?: number;
  timeoutMs?: number;
}): Promise<TripoModelResult> {
  const prompt = options.prompt.trim();
  if (!prompt || prompt.length > MAX_PROMPT_LENGTH) {
    throw new Error("Prompt must contain 1-" + MAX_PROMPT_LENGTH + " characters.");
  }
  const apiKey = options.apiKey ?? process.env.TRIPO_API_KEY;
  if (!apiKey?.trim()) {
    throw new Error("Arial's Tripo provider is not configured. Set TRIPO_API_KEY on the Sedance server.");
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const authorization = "Bearer " + apiKey.trim();
  const created = await fetchImpl(API_BASE + "/generation/text-to-model", {
    method: "POST",
    headers: { Authorization: authorization, "Content-Type": "application/json" },
    body: JSON.stringify({
      prompt,
      model: options.model ?? process.env.TRIPO_MODEL ?? DEFAULT_MODEL,
      texture: true,
      pbr: true,
    }),
    signal: options.signal,
  });
  const createdData = await readEnvelope<{ task_id?: string }>(created);
  if (!createdData.task_id) {
    throw new Error("Tripo did not return a generation task ID.");
  }

  const deadline = Date.now() + (options.timeoutMs ?? 180_000);
  const pollIntervalMs = Math.max(0, options.pollIntervalMs ?? 2_000);
  while (Date.now() <= deadline) {
    if (options.signal?.aborted) {
      throw options.signal.reason ?? new Error("3D generation was cancelled.");
    }
    const response = await fetchImpl(
      API_BASE + "/tasks/" + encodeURIComponent(createdData.task_id),
      { method: "GET", headers: { Authorization: authorization }, signal: options.signal },
    );
    const task = await readEnvelope<TripoTask>(response);
    if (task.status === "success") {
      return {
        provider: "tripo",
        taskId: createdData.task_id,
        modelUrl: readHttpsModelUrl(task.output?.model_url),
      };
    }
    if (task.status === "failed" || task.status === "cancelled") {
      throw new Error(task.message || "Tripo generation " + task.status + ".");
    }
    if (task.status !== "queued" && task.status !== "running") {
      throw new Error("Tripo returned an unknown generation status.");
    }
    if (pollIntervalMs > 0) {
      await new Promise<void>((resolve, reject) => {
        let onAbort: (() => void) | undefined;
        const timer = setTimeout(() => {
          if (onAbort) options.signal?.removeEventListener("abort", onAbort);
          resolve();
        }, pollIntervalMs);
        onAbort = () => {
          clearTimeout(timer);
          if (onAbort) options.signal?.removeEventListener("abort", onAbort);
          reject(options.signal?.reason ?? new Error("3D generation was cancelled."));
        };
        options.signal?.addEventListener("abort", onAbort, { once: true });
      });
    }
  }
  throw new Error("Tripo generation timed out. Retry later; the task may still be processing.");
}
