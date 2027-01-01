import { describe, expect, it, vi } from "vitest";
import {
  createScreenRelayActionExecutor,
  createScreenRelayRealtimeSource,
  encodeScreenRelayInputRecords,
  parseScreenRelayFrameMessage,
} from "./screen-relay-adapter.js";

function relayFrame() {
  const payload = new Uint8Array([0, 0, 0, 1, 0x65, 0x88]);
  const message = new Uint8Array(20 + 12 + payload.length);
  message.set([0x4e, 0x53, 0x4c, 0x31, 1, 1]);
  const view = new DataView(message.buffer);
  view.setUint32(8, 7, false);
  view.setUint32(12, 9, false);
  view.setUint32(16, 12 + payload.length, false);
  view.setUint16(20, 1920, false);
  view.setUint16(22, 1080, false);
  view.setBigUint64(24, 1_234_000n, false);
  message.set(payload, 32);
  return message;
}

class FakeSocket {
  binaryType = "";
  readyState = 1;
  listeners = new Map<string, ((event: any) => void)[]>();
  sent: Uint8Array[] = [];
  closed = false;

  addEventListener(type: string, listener: (event: any) => void) {
    const list = this.listeners.get(type) ?? [];
    list.push(listener);
    this.listeners.set(type, list);
  }
  send(data: Uint8Array) { this.sent.push(new Uint8Array(data)); }
  close() { this.closed = true; }
  emit(type: string, event: any = {}) {
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }
}

describe("Screen Relay adapter", () => {
  it("parses an NSL1 H.264 frame and rejects malformed headers", () => {
    const parsed = parseScreenRelayFrameMessage(relayFrame());
    expect(parsed).toMatchObject({
      generation: 7,
      sequence: 9,
      width: 1920,
      height: 1080,
      capturedAtMs: 1234,
    });
    expect(parsed?.data).toEqual(new Uint8Array([0, 0, 0, 1, 0x65, 0x88]));
    expect(parseScreenRelayFrameMessage(new Uint8Array([1, 2, 3]))).toBeNull();
  });

  it("opens a read-only authenticated stream, forwards H.264 and ACKs frames", () => {
    const socket = new FakeSocket();
    const factory = vi.fn(() => socket);
    const source = createScreenRelayRealtimeSource({
      baseUrl: "http://127.0.0.1:8080",
      token: "private-token",
      webSocketFactory: factory,
    });
    const onFrame = vi.fn();
    const unsubscribe = source.subscribeFrames(onFrame);

    expect(factory).toHaveBeenCalledWith(
      "ws://127.0.0.1:8080/stream?view=1",
      ["nsl1", "bearer.private-token"],
    );
    const cursorNotice = new Uint8Array(20);
    cursorNotice.set([0x4e, 0x53, 0x4c, 0x31, 1, 6]);
    socket.emit("message", { data: cursorNotice.buffer });
    expect(socket.closed).toBe(false);
    expect(onFrame).not.toHaveBeenCalled();

    socket.emit("message", { data: relayFrame().buffer });

    expect(onFrame).toHaveBeenCalledWith(expect.objectContaining({
      sequence: 9,
      capturedAtMs: 1234,
      mimeType: "video/h264",
      width: 1920,
      height: 1080,
    }));
    expect(socket.sent).toHaveLength(1);
    expect(Array.from(socket.sent[0]?.slice(0, 6))).toEqual([0x4e, 0x53, 0x4c, 0x31, 1, 2]);
    unsubscribe();
    expect(socket.closed).toBe(true);
  });

  it("requires HTTPS for non-loopback hosts and an access token for control", async () => {
    expect(() => createScreenRelayRealtimeSource({ baseUrl: "http://relay.example" })).toThrow(/requires HTTPS/i);
    expect(() => createScreenRelayRealtimeSource({ baseUrl: "https://relay.example" })).toThrow(/requires an access token/i);
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ applied: 3 }), { status: 200 })) as unknown as typeof fetch;
    const executor = createScreenRelayActionExecutor({ baseUrl: "https://relay.example", fetchImpl });
    const result = await executor.execute(
      { id: "no-token", kind: "click", payload: { x: 0.5, y: 0.5 } },
      new AbortController().signal,
    );
    expect(result.status).toBe("denied");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("rejects oversized and implausibly large desktop frames", () => {
    const oversized = new Uint8Array(20 + 12 + 8 * 1024 * 1024 + 1);
    expect(parseScreenRelayFrameMessage(oversized)).toBeNull();
    const hugeDimensions = relayFrame();
    new DataView(hugeDimensions.buffer).setUint16(20, 8192, false);
    new DataView(hugeDimensions.buffer).setUint16(22, 8192, false);
    expect(parseScreenRelayFrameMessage(hugeDimensions)).toBeNull();
  });

  it("encodes only complete 16-byte input records", () => {
    expect(encodeScreenRelayInputRecords([new Uint8Array(16)])).toHaveLength(16);
    expect(() => encodeScreenRelayInputRecords([])).toThrow(/1\.\.256/);
    expect(() => encodeScreenRelayInputRecords([new Uint8Array(15)])).toThrow(/record size/);
  });

  it("sends click input with the bearer token and checks the applied count", async () => {
    let request: RequestInit | undefined;
    const fetchImpl = vi.fn(async (_url: URL, init: RequestInit) => {
      request = init;
      return new Response(JSON.stringify({ applied: 3 }), { status: 200 });
    }) as unknown as typeof fetch;
    const executor = createScreenRelayActionExecutor({
      baseUrl: "http://127.0.0.1:8080",
      token: "private-token",
      fetchImpl,
    });

    const result = await executor.execute(
      { id: "click-1", kind: "click", payload: { x: 0.5, y: 0.25 } },
      new AbortController().signal,
    );

    expect(result.status).toBe("completed");
    expect(fetchImpl).toHaveBeenCalledOnce();
    expect((request?.headers as Headers).get("authorization")).toBe("Bearer private-token");
    expect((request?.body as Uint8Array).byteLength).toBe(48);
  });

  it("preserves a configured path prefix for the input endpoint", async () => {
    let requestedUrl = "";
    const fetchImpl = vi.fn(async (url: URL) => {
      requestedUrl = url.toString();
      return new Response(JSON.stringify({ applied: 3 }), { status: 200 });
    }) as unknown as typeof fetch;
    const executor = createScreenRelayActionExecutor({
      baseUrl: "https://relay.example/desktop",
      token: "private-token",
      fetchImpl,
    });
    await executor.execute(
      { id: "path-click", kind: "click", payload: { x: 0.2, y: 0.4 } },
      new AbortController().signal,
    );
    expect(requestedUrl).toBe("https://relay.example/desktop/input");
  });

  it("does not retry partially applied input", async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify({ applied: 1 }), { status: 200 }),
    ) as unknown as typeof fetch;
    const executor = createScreenRelayActionExecutor({
      baseUrl: "http://127.0.0.1:8080",
      token: "private-token",
      fetchImpl,
    });

    const result = await executor.execute(
      { id: "click-2", kind: "click", payload: { x: 10, y: 20 } },
      new AbortController().signal,
    );

    expect(result.status).toBe("failed");
    expect(fetchImpl).toHaveBeenCalledOnce();
  });
});
