import { createSignal, onCleanup, Show } from "solid-js";
import { SettingsSection } from "../../components/solid/settings-ui.tsx";

const HEADER_BYTES = 20;
const FRAME_TYPE = 1;
const ACK_TYPE = 2;
const MAX_PENDING_FRAMES = 90;
const MAX_PENDING_BYTES = 8 * 1024 * 1024;

type RelaySocket = WebSocket & { binaryType: BinaryType };

function codecFromKeyframe(bytes: Uint8Array): string {
  for (let i = 0; i + 7 < bytes.length; i += 1) {
    let nal = 0;
    if (bytes[i] === 0 && bytes[i + 1] === 0 && bytes[i + 2] === 1) nal = i + 3;
    else if (
      bytes[i] === 0 && bytes[i + 1] === 0 &&
      bytes[i + 2] === 0 && bytes[i + 3] === 1
    ) nal = i + 4;
    if (nal && nal + 3 < bytes.length && ((bytes[nal] ?? 0) & 0x1f) === 7) {
      return `avc1.${[bytes[nal + 1] ?? 0, bytes[nal + 2] ?? 0, bytes[nal + 3] ?? 0]
        .map((value) => value.toString(16).padStart(2, "0")).join("")}`;
    }
  }
  throw new Error("The first desktop keyframe did not contain H.264 SPS data.");
}

function makeAck(generation: number, sequence: number, waitedMs: number): Uint8Array {
  const message = new Uint8Array(HEADER_BYTES + 4);
  message.set([0x4e, 0x53, 0x4c, 0x31, 1, ACK_TYPE], 0);
  const view = new DataView(message.buffer);
  view.setUint32(8, generation, false);
  view.setUint32(12, sequence, false);
  view.setUint32(16, 4, false);
  view.setUint32(20, Math.min(0xffff_ffff, Math.max(0, Math.round(waitedMs * 1000))), false);
  return message;
}

function validateBaseUrl(value: string): URL {
  const url = new URL(value);
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("Use an HTTP or HTTPS Screen Relay address.");
  }
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname.toLowerCase());
  if (url.protocol === "http:" && !loopback) {
    throw new Error("Use HTTPS for Screen Relay hosts outside this device.");
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error("Remove credentials, query parameters and fragments from the address.");
  }
  return url;
}

/**
 * Read-only Screen Relay viewer. The token is held only in component memory,
 * offered as a WebSocket subprotocol, and never written to a URL or storage.
 */

function makeInputRecord(type: number, code = 0, value = 0, x = 0, y = 0): Uint8Array {
  const record = new Uint8Array(16);
  const view = new DataView(record.buffer);
  record[0] = type;
  view.setUint16(2, code, false);
  view.setInt32(4, value, false);
  view.setUint16(8, x, false);
  view.setUint16(10, y, false);
  return record;
}

function encodeInput(records: Uint8Array[]): Uint8Array {
  const body = new Uint8Array(records.length * 16);
  records.forEach((record, index) => body.set(record, index * 16));
  return body;
}

function scaledPoint(value: number): number {
  return Math.max(0, Math.min(65535, Math.round(value * 65535)));
}

function keyCode(key: string): number | undefined {
  const codes: Record<string, number> = {
    enter: 0x28, escape: 0x29, backspace: 0x2a, tab: 0x2b, space: 0x2c,
    delete: 0x4c, home: 0x4a, end: 0x4d, pageup: 0x4b, pagedown: 0x4e,
    arrowright: 0x4f, arrowleft: 0x50, arrowdown: 0x51, arrowup: 0x52,
  };
  return codes[key.toLowerCase()];
}

export function ScreenRelayLiveView() {
  const [baseUrl, setBaseUrl] = createSignal("");
  const [token, setToken] = createSignal("");
  const [status, setStatus] = createSignal("Not connected. Enter the Screen Relay host to watch a desktop.");
  const [connected, setConnected] = createSignal(false);
  const [dimensions, setDimensions] = createSignal("");
  const [frames, setFrames] = createSignal(0);
  const [controlsEnabled, setControlsEnabled] = createSignal(false);
  const [agentCursor, setAgentCursor] = createSignal<{ x: number; y: number } | null>(null);
  const [actionStatus, setActionStatus] = createSignal("Desktop control is off.");
  const [textToType, setTextToType] = createSignal("");
  const [keyToPress, setKeyToPress] = createSignal("enter");
  let screenSurface: HTMLDivElement | undefined;

  let canvas: HTMLCanvasElement | undefined;
  let socket: RelaySocket | undefined;
  let decoder: any;
  let activeGeneration = 0;
  let lastSequence = 0;
  let lastTimestamp = -1;
  let pendingBytes = 0;
  const pending = new Map<number, { timestamp: number; generation: number; sequence: number; bytes: number; arrivedAt: number }>();

  const closeDecoder = () => {
    const current = decoder;
    decoder = undefined;
    pending.clear();
    pendingBytes = 0;
    if (current && current.state !== "closed") {
      try { current.close(); } catch {}
    }
  };

  const disconnect = (message = "Disconnected from Screen Relay.", updateUi = true) => {
    const current = socket;
    socket = undefined;
    if (current && current.readyState < WebSocket.CLOSING) {
      try { current.close(1000, "SEDANCE viewer closed"); } catch {}
    }
    closeDecoder();
    if (canvas) canvas.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
    if (updateUi) {
      setFrames(0);
      setDimensions("");
      setControlsEnabled(false);
      setAgentCursor(null);
      setActionStatus("Desktop control is off.");
      setConnected(false);
      setStatus(message);
    }
  };

  const connect = (event: SubmitEvent) => {
    event.preventDefault();
    disconnect("Connecting to Screen Relay…");
    try {
      const base = validateBaseUrl(baseUrl().trim());
      const credential = token().trim();
      const isLoopback = ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname.toLowerCase());
      if (!isLoopback && !credential) {
        throw new Error("Remote Screen Relay viewing requires an access token.");
      }
      if (credential && !/^[A-Za-z0-9._~-]{1,512}$/.test(credential)) {
        throw new Error("The access token contains unsupported characters.");
      }
      if (!("VideoDecoder" in window) || !("EncodedVideoChunk" in window)) {
        throw new Error("This browser does not support WebCodecs H.264 decoding.");
      }
      base.protocol = base.protocol === "https:" ? "wss:" : "ws:";
      base.pathname = `${base.pathname.replace(/\/$/, "")}/stream`;
      base.search = "?view=1";
      const protocols = credential ? ["nsl1", `bearer.${credential}`] : ["nsl1"];
      const active = new WebSocket(base.toString(), protocols) as RelaySocket;
      socket = active;
      active.binaryType = "arraybuffer";
      activeGeneration = 0;
      lastSequence = 0;
      lastTimestamp = -1;
      setFrames(0);
      setDimensions("");
      setStatus("Opening read-only desktop stream…");

      active.addEventListener("open", () => {
        if (socket !== active) return;
        setConnected(true);
        setStatus("Connected. Waiting for the first desktop keyframe…");
      });

      active.addEventListener("message", (event) => {
        if (socket !== active || !(event.data instanceof ArrayBuffer)) return;
        const bytes = new Uint8Array(event.data);
        if (bytes.byteLength > MAX_PENDING_BYTES + HEADER_BYTES + 12) {
          disconnect("The desktop stream frame exceeded the maximum accepted size.");
          return;
        }
        if (bytes.byteLength < HEADER_BYTES ||
          bytes[0] !== 0x4e || bytes[1] !== 0x53 || bytes[2] !== 0x4c || bytes[3] !== 0x31 ||
          bytes[4] !== 1) {
          disconnect("Screen Relay sent an unsupported or malformed message.");
          return;
        }
        // Screen Relay also emits cursor messages on view-only streams; this viewer ignores them.
        if (bytes[5] === 6) return;
        if (bytes[5] !== FRAME_TYPE || bytes.byteLength < HEADER_BYTES + 12) {
          disconnect("Screen Relay sent an unsupported message.");
          return;
        }
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        const flags = view.getUint16(6, false);
        if ((flags & ~1) !== 0) { disconnect("The desktop stream used unsupported frame flags."); return; }
        const generation = view.getUint32(8, false);
        const sequence = view.getUint32(12, false);
        const payloadLength = view.getUint32(16, false);
        if (payloadLength !== bytes.byteLength - HEADER_BYTES || generation === 0 || sequence === 0) {
          disconnect("The desktop stream frame header is invalid.");
          return;
        }
        const width = view.getUint16(HEADER_BYTES, false);
        const height = view.getUint16(HEADER_BYTES + 2, false);
        const captureUs = view.getBigUint64(HEADER_BYTES + 4, false);
        const data = bytes.subarray(HEADER_BYTES + 12);
        const keyframe = (flags & 1) !== 0;
        if (!width || !height || !data.byteLength || width > 8192 || height > 8192 || width * height > 16_777_216) {
          disconnect("The desktop stream reported invalid frame dimensions.");
          return;
        }

        if (generation !== activeGeneration) {
          if (!keyframe || sequence !== 1) {
            disconnect("A new desktop stream generation did not begin with a keyframe.");
            return;
          }
          closeDecoder();
          activeGeneration = generation;
          lastSequence = 0;
          lastTimestamp = -1;
          try {
            const codec = codecFromKeyframe(data);
            const Decoder = (window as any).VideoDecoder;
            let activeDecoder: any;
            activeDecoder = new Decoder({
              output: (frame: any) => {
                if (socket !== active || !canvas || decoder !== activeDecoder) {
                  frame.close();
                  return;
                }
                const item = pending.get(frame.timestamp);
                if (!item || item.generation !== activeGeneration) {
                  frame.close();
                  disconnect("The H.264 decoder returned an unexpected frame.");
                  return;
                }
                const context = canvas.getContext("2d");
                if (!context) {
                  frame.close();
                  disconnect("The desktop video canvas is unavailable.");
                  return;
                }
                try {
                  if (canvas.width !== frame.displayWidth || canvas.height !== frame.displayHeight) {
                    canvas.width = frame.displayWidth;
                    canvas.height = frame.displayHeight;
                    setDimensions(`${frame.displayWidth} × ${frame.displayHeight}`);
                  }
                  context.drawImage(frame, 0, 0, canvas.width, canvas.height);
                } finally {
                  frame.close();
                }
                pending.delete(item.timestamp);
                pendingBytes -= item.bytes;
                if (socket === active && active.readyState === WebSocket.OPEN) {
                  active.send(makeAck(item.generation, item.sequence, performance.now() - item.arrivedAt).buffer as ArrayBuffer);
                }
                setFrames((count) => count + 1);
                setStatus("Live desktop video · read-only viewing");
              },
              error: (error: Error) => {
                if (socket === active) disconnect(`H.264 decoding failed: ${error.message}`);
              },
            });
            decoder = activeDecoder;
            decoder.configure({
              codec,
              codedWidth: width,
              codedHeight: height,
              optimizeForLatency: true,
            });
          } catch (error) {
            disconnect(error instanceof Error ? error.message : "Could not initialize H.264 decoding.");
            return;
          }
        }

        if (sequence !== lastSequence + 1 || captureUs > BigInt(Number.MAX_SAFE_INTEGER) || captureUs <= BigInt(Math.max(0, lastTimestamp)) ||
          pending.size >= MAX_PENDING_FRAMES || pendingBytes + data.byteLength > MAX_PENDING_BYTES) {
          disconnect("Desktop frames arrived out of order or exceeded the safe decode buffer.");
          return;
        }
        const timestamp = Number(captureUs);
        if (pending.has(timestamp)) {
          disconnect("The desktop stream repeated a frame timestamp.");
          return;
        }
        if (!decoder || (lastSequence === 0 && !keyframe)) {
          disconnect("The desktop stream is waiting for a valid keyframe.");
          return;
        }
        lastSequence = sequence;
        lastTimestamp = timestamp;
        pending.set(timestamp, {
          timestamp,
          generation,
          sequence,
          bytes: data.byteLength,
          arrivedAt: performance.now(),
        });
        pendingBytes += data.byteLength;
        try {
          const Chunk = (window as any).EncodedVideoChunk;
          decoder.decode(new Chunk({ type: keyframe ? "key" : "delta", timestamp, data }));
        } catch (error) {
          disconnect(error instanceof Error ? error.message : "Could not queue a desktop video frame.");
        }
      });

      active.addEventListener("error", () => {
        if (socket === active) setStatus("Could not reach Screen Relay. Check the host, token and allowed browser origin.");
      });
      active.addEventListener("close", (event) => {
        if (socket !== active) return;
        socket = undefined;
        closeDecoder();
        setConnected(false);
        setStatus(event.reason ? `Stream closed: ${event.reason}` : `Stream disconnected (code ${event.code}).`);
      });
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not connect to Screen Relay.");
    }
  };


  const sendInput = async (records: Uint8Array[]) => {
    if (!controlsEnabled() || !socket || socket.readyState !== WebSocket.OPEN) {
      setActionStatus("Connect and explicitly enable desktop controls first.");
      return;
    }
    if (!token().trim()) {
      setActionStatus("Desktop input requires an access token. Read-only viewing can remain connected without one.");
      return;
    }
    if (records.length < 1 || records.length > 256) {
      setActionStatus("This action is outside the supported input limit.");
      return;
    }
    try {
      const inputUrl = validateBaseUrl(baseUrl().trim());
      inputUrl.pathname = `${inputUrl.pathname.replace(/\/$/, "")}/input`;
      inputUrl.search = "";
      const response = await fetch(inputUrl, {
        method: "POST",
        headers: {
          "content-type": "application/octet-stream",
          ...(token().trim() ? { authorization: `Bearer ${token().trim()}` } : {}),
        },
        body: encodeInput(records).buffer as ArrayBuffer,
      });
      if (!response.ok) throw new Error(`Desktop host rejected input (HTTP ${response.status}).`);
      const result = await response.json() as { applied?: unknown };
      if (result.applied !== records.length) throw new Error("Desktop host did not confirm every input event; action was not retried.");
      setActionStatus("Action delivered to the desktop host.");
    } catch (error) {
      setActionStatus(error instanceof Error ? error.message : "Desktop input failed.");
    }
  };

  const handleSurfaceClick = (event: MouseEvent) => {
    if (!controlsEnabled() || !screenSurface) return;
    const rect = screenSurface.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
    setAgentCursor({ x, y });
    const px = scaledPoint(x);
    const py = scaledPoint(y);
    void sendInput([
      makeInputRecord(3, 0, 0, px, py),
      makeInputRecord(4, 1, 0, px, py),
      makeInputRecord(5, 1, 0, px, py),
    ]);
  };

  const sendText = () => {
    const value = textToType();
    const characters = Array.from(value);
    if (!characters.length || characters.length > 256) {
      setActionStatus("Enter between 1 and 256 characters per action.");
      return;
    }
    const records = characters.map((character) =>
      makeInputRecord(8, 0, character.codePointAt(0) ?? 0));
    void sendInput(records);
    setTextToType("");
  };

  const sendKey = () => {
    const code = keyCode(keyToPress());
    if (!code) {
      setActionStatus("That key is not supported by this quick-control panel.");
      return;
    }
    void sendInput([makeInputRecord(1, code), makeInputRecord(2, code)]);
  };

  onCleanup(() => {
    // Disposal must release host resources without writing to reactive signals.
    // The socket reference is cleared before close, so its close handler is inert.
    disconnect("Viewer closed.", false);
  });

  return (
    <SettingsSection
      title="Desktop Live View"
      description="Continuous, read-only H.264 viewing through Screen Relay. The desktop owner must start Screen Relay and grant access."
    >
      <div class="settings-stack">
        <form class="settings-stack" onSubmit={connect}>
          <label class="settings-row">
            <span>Screen Relay host (for example, https://desktop-host:8765)</span>
            <input
              class="text-input"
              type="url"
              required
              value={baseUrl()}
              onInput={(event) => setBaseUrl(event.currentTarget.value)}
              placeholder="https://your-desktop-host:8765"
              disabled={connected()}
            />
          </label>
          <label class="settings-row">
            <span>Access token or watch-grant token (required for remote hosts)</span>
            <input
              class="text-input"
              type="password"
              value={token()}
              onInput={(event) => setToken(event.currentTarget.value)}
              autocomplete="off"
              spellcheck={false}
              placeholder="Required remotely; kept in memory only"
              disabled={connected()}
            />
          </label>
          <div class="settings-row">
            <p class="settings-row__desc" role="status">{status()}</p>
            <div class="settings-row__actions">
              <Show when={!connected()} fallback={
                <button class="btn" type="button" onClick={() => disconnect()}>Disconnect</button>
              }>
                <button class="btn btn--primary" type="submit">Connect desktop</button>
              </Show>
            </div>
          </div>
        </form>
        <label class="settings-row" style={{ "max-width": "1100px" }}>
          <span>
            <input type="checkbox" checked={controlsEnabled()} disabled={!connected() || !token().trim()}
              onChange={(event) => {
                setControlsEnabled(event.currentTarget.checked);
                setActionStatus(event.currentTarget.checked
                  ? "Controls enabled. Clicking the desktop image sends input to the connected host."
                  : "Desktop control is off.");
                if (!event.currentTarget.checked) setAgentCursor(null);
              }} />
            {" "}Enable desktop input (explicit opt-in)
          </span>
          <p class="settings-row__desc">Input is sent to the connected desktop host. The agent cursor below is a separate visual overlay; this viewer does not guarantee background input or prevent the host OS pointer from moving.</p>
        </label>
        <div style={{
          width: "100%",
          "max-width": "1100px",
          position: "relative",
          "min-height": "220px",
          "background": "#09090b",
          "border": "1px solid var(--border, #27272a)",
          "border-radius": "12px",
          overflow: "hidden",
          display: "grid",
          "place-items": "center",
        }}>
          <div ref={screenSurface} onClick={handleSurfaceClick}
            style={{ position: "relative", width: "100%", "min-height": "220px", cursor: controlsEnabled() ? "crosshair" : "default" }}>
          <canvas
            ref={canvas}
            aria-label="Continuous read-only desktop video"
            style={{ display: "block", width: "100%", "max-height": "70vh", "object-fit": "contain", "pointer-events": "none" }}
          />
          <Show when={agentCursor()}>
            {(point) => <div aria-label="SEDANCE agent cursor" style={{
              position: "absolute", left: `${point().x * 100}%`, top: `${point().y * 100}%`,
              width: "18px", height: "18px", "border-radius": "50%",
              border: "2px solid #fff", background: "#7c3aed",
              "box-shadow": "0 0 0 5px rgba(124,58,237,.28), 0 2px 8px #000",
              transform: "translate(-3px, -3px)", "pointer-events": "none", "z-index": "2",
            }} />}
          </Show>
          </div>
          <Show when={!connected() && frames() === 0}>
            <p class="settings-row__desc">Desktop video will appear here after connection.</p>
          </Show>
        </div>
        <div class="settings-stack" style={{ "max-width": "1100px" }}>
          <p class="settings-row__desc" role="status">{actionStatus()}</p>
          <div class="settings-row" style={{ display: "flex", gap: "8px", "flex-wrap": "wrap" }}>
            <input class="text-input" aria-label="Text to type on desktop" value={textToType()}
              onInput={(event) => setTextToType(event.currentTarget.value)}
              placeholder="Type into the focused desktop field" disabled={!controlsEnabled()} />
            <button class="btn" type="button" onClick={sendText} disabled={!controlsEnabled() || !textToType()}>Type text</button>
          </div>
          <div class="settings-row" style={{ display: "flex", gap: "8px", "flex-wrap": "wrap" }}>
            <select class="text-input" aria-label="Desktop key" value={keyToPress()}
              onChange={(event) => setKeyToPress(event.currentTarget.value)} disabled={!controlsEnabled()}>
              <option value="enter">Enter</option><option value="escape">Escape</option>
              <option value="tab">Tab</option><option value="backspace">Backspace</option>
              <option value="space">Space</option><option value="arrowup">Arrow up</option>
              <option value="arrowdown">Arrow down</option><option value="arrowleft">Arrow left</option>
              <option value="arrowright">Arrow right</option>
            </select>
            <button class="btn" type="button" onClick={sendKey} disabled={!controlsEnabled()}>Press key</button>
          </div>
        </div>
        <p class="settings-row__desc">
          {connected() ? `Receiving ${frames()} decoded frames${dimensions() ? ` · ${dimensions()}` : ""}. No recording is performed.` : "Connected desktop. Enable desktop input above to use the supervised controls."}
        </p>
      </div>
    </SettingsSection>
  );
}
