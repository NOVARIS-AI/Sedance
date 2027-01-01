/**
 * Optional desktop media/control adapter for vercel-labs/screen-relay.
 *
 * Uses the documented NSL1 H.264 stream and 16-byte input protocol directly,
 * so SEDANCE does not vendor or fork the screen-relay engine. The host must
 * separately install and start screen-relay. Viewer connections are read-only;
 * control requests use the authenticated HTTP input endpoint.
 *
 * Upstream: https://github.com/vercel-labs/screen-relay
 * Pinned protocol reference checked against upstream main at 2026-12-18.
 * License: Apache-2.0 (the optional upstream engine's x264 linkage has
 * separate GPL obligations; see upstream THIRD-PARTY-NOTICES.md).
 */

import type {
  ComputerAction,
  ComputerActionResult,
  ComputerActionExecutor,
  ComputerFrame,
  ComputerRealtimeSource,
  ComputerSafetyPolicy,
  ComputerSession,
  ComputerSessionObserver,
} from "./computer-use-session.js";
import { createComputerSession } from "./computer-use-session.js";

const NSL1_HEADER_BYTES = 20;
const NSL1_VERSION = 1;
const NSL1_FRAME = 1;
const NSL1_ACK = 2;
const INPUT_RECORD_BYTES = 16;
const MAX_INPUT_RECORDS = 256;
const MAX_FRAME_BYTES = 8 * 1024 * 1024;
const MAX_FRAME_PIXELS = 16_777_216;

type RelaySocket = {
  binaryType: string;
  readyState: number;
  addEventListener(type: "open" | "close" | "error", listener: (event: unknown) => void): void;
  addEventListener(type: "message", listener: (event: { data: unknown }) => void): void;
  send(data: Uint8Array): void;
  close(code?: number, reason?: string): void;
};

export type ScreenRelayAdapterOptions = {
  baseUrl: string;
  token?: string;
  fetchImpl?: typeof fetch;
  webSocketFactory?: (url: string, protocols: string[]) => RelaySocket;
  now?: () => number;
};

export type ParsedScreenRelayFrame = {
  generation: number;
  sequence: number;
  width: number;
  height: number;
  capturedAtMs: number;
  data: Uint8Array;
};

function normalizedBaseUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("Screen Relay baseUrl must be an absolute HTTP(S) URL");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Screen Relay baseUrl must use HTTP or HTTPS");
  }
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname.toLowerCase());
  if (url.protocol === "http:" && !loopback) {
    throw new Error("Screen Relay requires HTTPS for non-loopback hosts");
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error("Screen Relay baseUrl must not contain credentials, query, or fragment");
  }
  url.pathname = url.pathname.replace(/\/$/, "");
  return url;
}

function validateRelayToken(token?: string): void {
  if (token && !/^[A-Za-z0-9._~-]{1,512}$/.test(token)) {
    throw new Error("Screen Relay token contains unsupported characters");
  }
}

function asBytes(value: unknown): Uint8Array | undefined {
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  return undefined;
}

export function parseScreenRelayFrameMessage(message: Uint8Array): ParsedScreenRelayFrame | null {
  if (message.byteLength < NSL1_HEADER_BYTES + 12 ||
      message.byteLength > NSL1_HEADER_BYTES + 12 + MAX_FRAME_BYTES) return null;
  if (
    message[0] !== 0x4e || message[1] !== 0x53 ||
    message[2] !== 0x4c || message[3] !== 0x31 ||
    message[4] !== NSL1_VERSION || message[5] !== NSL1_FRAME
  ) return null;

  const view = new DataView(message.buffer, message.byteOffset, message.byteLength);
  const flags = view.getUint16(6, false);
  const generation = view.getUint32(8, false);
  const sequence = view.getUint32(12, false);
  const payloadLength = view.getUint32(16, false);
  if ((flags & ~1) !== 0 || generation === 0 || sequence === 0 || payloadLength !== message.byteLength - NSL1_HEADER_BYTES) {
    return null;
  }

  const width = view.getUint16(NSL1_HEADER_BYTES, false);
  const height = view.getUint16(NSL1_HEADER_BYTES + 2, false);
  const captureTimeUs = view.getBigUint64(NSL1_HEADER_BYTES + 4, false);
  if (
    width === 0 || height === 0 || width * height > MAX_FRAME_PIXELS ||
    captureTimeUs > BigInt(Number.MAX_SAFE_INTEGER) * 1000n
  ) return null;
  const data = message.slice(NSL1_HEADER_BYTES + 12);
  if (data.byteLength === 0) return null;

  return {
    generation,
    sequence,
    width,
    height,
    capturedAtMs: Number(captureTimeUs / 1000n),
    data,
  };
}

function frameAck(generation: number, sequence: number): Uint8Array {
  const message = new Uint8Array(NSL1_HEADER_BYTES);
  message.set([0x4e, 0x53, 0x4c, 0x31, NSL1_VERSION, NSL1_ACK], 0);
  const view = new DataView(message.buffer);
  view.setUint32(8, generation, false);
  view.setUint32(12, sequence, false);
  view.setUint32(16, 0, false);
  return message;
}

/** Opens a read-only H.264 viewer stream and forwards complete access units. */
export function createScreenRelayRealtimeSource(
  options: ScreenRelayAdapterOptions,
): ComputerRealtimeSource {
  const base = normalizedBaseUrl(options.baseUrl);
  validateRelayToken(options.token);
  const isLoopback = ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname.toLowerCase());
  if (!isLoopback && !options.token?.trim()) {
    throw new Error("Remote Screen Relay viewing requires an access token");
  }
  const listeners = new Set<(frame: ComputerFrame) => void>();
  let socket: RelaySocket | undefined;

  const connect = () => {
    if (socket || listeners.size === 0) return;
    const streamUrl = new URL(base.toString());
    streamUrl.protocol = streamUrl.protocol === "https:" ? "wss:" : "ws:";
    streamUrl.pathname = `${streamUrl.pathname.replace(/\/$/, "")}/stream`;
    streamUrl.search = "?view=1";
    const protocols = ["nsl1"];
    if (options.token) protocols.push(`bearer.${options.token}`);

    // SAFETY: The browser WebSocket implements the relay socket event and binary interfaces used here.
    const factory = options.webSocketFactory ??
      ((url: string, offered: string[]) => new WebSocket(url, offered) as RelaySocket);
    const active = factory(streamUrl.toString(), protocols);
    socket = active;
    active.binaryType = "arraybuffer";

    active.addEventListener("message", (event) => {
      if (socket !== active) return;
      const bytes = asBytes(event.data);
      if (!bytes) return;
      // View-only streams may also carry cursor updates (NSL1 type 6). The current
      // SEDANCE media contract forwards video frames only, so safely ignore them.
      if (
        bytes.byteLength >= NSL1_HEADER_BYTES &&
        bytes[0] === 0x4e && bytes[1] === 0x53 && bytes[2] === 0x4c &&
        bytes[3] === 0x31 && bytes[4] === NSL1_VERSION && bytes[5] === 6
      ) return;
      const parsed = parseScreenRelayFrameMessage(bytes);
      if (!parsed) {
        active.close(1002, "Invalid NSL1 frame");
        return;
      }
      const frame: ComputerFrame = {
        sequence: parsed.sequence,
        capturedAtMs: parsed.capturedAtMs,
        mimeType: "video/h264",
        width: parsed.width,
        height: parsed.height,
        data: parsed.data,
      };
      for (const listener of [...listeners]) {
        try {
          listener(frame);
        } catch {
          // A single observer must not stall the shared stream or its ACK window.
        }
      }
      // ACK after synchronous delivery; downstream consumers own any further buffering.
      active.send(frameAck(parsed.generation, parsed.sequence));
    });
    const clear = () => {
      if (socket === active) socket = undefined;
    };
    active.addEventListener("close", clear);
    active.addEventListener("error", clear);
  };

  return {
    subscribeFrames(listener) {
      listeners.add(listener);
      connect();
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0 && socket) {
          const active = socket;
          socket = undefined;
          active.close(1000, "No SEDANCE frame subscribers");
        }
      };
    },
  };
}

function coord(value: unknown, name: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`Screen Relay action requires numeric ${name}`);
  }
  const scaled = value >= 0 && value <= 1 ? Math.round(value * 65535) : Math.round(value);
  if (scaled < 0 || scaled > 65535) throw new Error(`Screen Relay ${name} must be within 0..65535`);
  return scaled;
}

function inputRecord(
  type: number,
  code = 0,
  value = 0,
  x = 0,
  y = 0,
): Uint8Array {
  const record = new Uint8Array(INPUT_RECORD_BYTES);
  const view = new DataView(record.buffer);
  record[0] = type;
  view.setUint16(2, code, false);
  view.setInt32(4, value, false);
  view.setUint16(8, x, false);
  view.setUint16(10, y, false);
  return record;
}

function keyUsage(key: string): number {
  const keys: Record<string, number> = {
    enter: 0x28, return: 0x28, escape: 0x29, esc: 0x29, backspace: 0x2a,
    tab: 0x2b, space: 0x2c, delete: 0x4c, home: 0x4a, end: 0x4d,
    pageup: 0x4b, pagedown: 0x4e, arrowright: 0x4f, right: 0x4f,
    arrowleft: 0x50, left: 0x50, arrowdown: 0x51, down: 0x51,
    arrowup: 0x52, up: 0x52,
  };
  const usage = keys[key.toLowerCase()];
  if (!usage) throw new Error(`Unsupported Screen Relay key: ${key}`);
  return usage;
}

function recordsForAction(action: ComputerAction): Uint8Array[] {
  const payload = action.payload;
  switch (action.kind) {
    case "click": {
      const x = coord(payload.x, "x");
      const y = coord(payload.y, "y");
      return [
        inputRecord(3, 0, 0, x, y),
        inputRecord(4, 1, 0, x, y),
        inputRecord(5, 1, 0, x, y),
      ];
    }
    case "type": {
      const text = payload.text;
      if (typeof text !== "string" || text.length > 8192) {
        throw new Error("Screen Relay type action requires text up to 8192 characters");
      }
      const codepoints = Array.from(text, (character) => character.codePointAt(0)!);
      if (codepoints.some((point) => point === 0 || point > 0x10ffff || (point >= 0xd800 && point <= 0xdfff))) {
        throw new Error("Screen Relay text contains an invalid Unicode scalar");
      }
      return codepoints.map((point) => inputRecord(8, 0, point));
    }
    case "key":
      return [
        inputRecord(1, keyUsage(String(payload.key))),
        inputRecord(2, keyUsage(String(payload.key))),
      ];
    case "scroll": {
      const x = coord(payload.x ?? 0.5, "x");
      const y = coord(payload.y ?? 0.5, "y");
      const delta = typeof payload.deltaY === "number" ? payload.deltaY : 120;
      const steps = Math.max(-10, Math.min(10, Math.round(delta / 120)));
      if (steps === 0) return [];
      return [inputRecord(6, 0, steps * 120, x, y)];
    }
    case "drag": {
      const x1 = coord(payload.x1, "x1");
      const y1 = coord(payload.y1, "y1");
      const x2 = coord(payload.x2, "x2");
      const y2 = coord(payload.y2, "y2");
      return [
        inputRecord(3, 0, 0, x1, y1),
        inputRecord(4, 1, 0, x1, y1),
        inputRecord(3, 0, 0, x2, y2),
        inputRecord(5, 1, 0, x2, y2),
      ];
    }
    default:
      throw new Error(`Unsupported Screen Relay action kind: ${action.kind}`);
  }
}

export function encodeScreenRelayInputRecords(records: Uint8Array[]): Uint8Array {
  if (records.length < 1 || records.length > MAX_INPUT_RECORDS) {
    throw new Error(`Screen Relay input batches must contain 1..${MAX_INPUT_RECORDS} records`);
  }
  const bytes = new Uint8Array(records.length * INPUT_RECORD_BYTES);
  records.forEach((record, index) => {
    if (record.byteLength !== INPUT_RECORD_BYTES) throw new Error("Invalid Screen Relay input record size");
    bytes.set(record, index * INPUT_RECORD_BYTES);
  });
  return bytes;
}

/** Sends actions through Screen Relay's authenticated input endpoint. */
export function createScreenRelayActionExecutor(
  options: ScreenRelayAdapterOptions,
): ComputerActionExecutor {
  const base = normalizedBaseUrl(options.baseUrl);
  validateRelayToken(options.token);
  const fetchImpl = options.fetchImpl ?? fetch;

  return {
    async execute(action: ComputerAction, signal: AbortSignal): Promise<ComputerActionResult> {
      try {
        signal.throwIfAborted();
        if (!options.token?.trim()) {
          return { status: "denied", message: "Screen Relay desktop control requires an access token" };
        }
        const records = recordsForAction(action);
        if (records.length === 0) return { status: "completed", message: "No input was necessary" };
        for (let offset = 0; offset < records.length; offset += MAX_INPUT_RECORDS) {
          signal.throwIfAborted();
          const chunk = records.slice(offset, offset + MAX_INPUT_RECORDS);
          const body = encodeScreenRelayInputRecords(chunk);
          const headers = new Headers({ "content-type": "application/octet-stream" });
          if (options.token) headers.set("authorization", `Bearer ${options.token}`);
          const inputUrl = new URL(base.toString());
          inputUrl.pathname = `${inputUrl.pathname.replace(/\/$/, "")}/input`;
          inputUrl.search = "";
          const response = await fetchImpl(inputUrl, {
            method: "POST",
            headers,
            // SAFETY: Uint8Array.from creates an owned, non-shared buffer for the fetch body.
            body: Uint8Array.from(body).buffer as ArrayBuffer,
            signal,
          });
          if (!response.ok) {
            return { status: "failed", message: `Screen Relay input endpoint returned HTTP ${response.status}` };
          }
          // SAFETY: The JSON response is treated as untrusted; only the applied field is read and compared.
          const result = await response.json() as { applied?: unknown };
          if (result.applied !== chunk.length) {
            return {
              status: "failed",
              message: "Screen Relay applied only part of the input batch; inspect the desktop before retrying",
            };
          }
        }
        return { status: "completed", message: "Input delivered; verify the resulting desktop frame" };
      } catch (error) {
        if (signal.aborted) return { status: "cancelled", message: "Desktop action interrupted" };
        return {
          status: "failed",
          message: error instanceof Error ? error.message : "Screen Relay action failed",
        };
      }
    },
  };
}


/** Wires the upstream desktop transport into SEDANCE's guarded session lifecycle. */
export function createScreenRelayComputerSession(options: ScreenRelayAdapterOptions & {
  safety: ComputerSafetyPolicy;
  observer?: ComputerSessionObserver;
}): ComputerSession {
  return createComputerSession({
    source: createScreenRelayRealtimeSource(options),
    executor: createScreenRelayActionExecutor(options),
    safety: options.safety,
    observer: options.observer,
  });
}
