import { createEffect, createMemo, createSignal, onCleanup, Show } from "solid-js";
import type { GatewayBrowserClient } from "../../api/gateway.ts";
import { SettingsSection } from "../../components/solid/settings-ui.tsx";

type LiveViewPayload = {
  nodeId?: unknown;
  sequence?: unknown;
  width?: unknown;
  height?: unknown;
  mimeType?: unknown;
  data?: unknown;
};

export function LiveViewPanel(props: { client: GatewayBrowserClient | null }) {
  const [frame, setFrame] = createSignal<{
    nodeId: string;
    sequence: number;
    width: number;
    height: number;
    src: string;
  } | null>(null);
  const [observation, setObservation] = createSignal("");
  const [activeNodeId, setActiveNodeId] = createSignal<string | null>(null);
  const [status, setStatus] = createSignal("Waiting for a paired device to start Live View.");
  const [lastFrameAt, setLastFrameAt] = createSignal<number | null>(null);
  const [clock, setClock] = createSignal(Date.now());

  // Keep the last image visible for context, but never label an old frame as live.
  // SolidJS 2 uses an owned effect for lifecycle work; onMount is not exported.
  createEffect(() => {
    const timer = setInterval(() => setClock(Date.now()), 1000);
    onCleanup(() => clearInterval(timer));
  });

  const frameIsStale = createMemo(() => {
    const receivedAt = lastFrameAt();
    return receivedAt !== null && clock() - receivedAt > 5000;
  });

  createEffect(
    () => props.client,
    (client) => {
      // Defer reactive writes until after the effect's owned scope has completed.
      queueMicrotask(() => {
        setFrame(null);
        setObservation("");
        setActiveNodeId(null);
        setLastFrameAt(null);
        setStatus(
          client
            ? "Connected. Waiting for a paired device to start Live View."
            : "Connect to the SEDANCE Gateway to receive Live View.",
        );
      });

      if (!client || typeof client.addEventListener !== "function") {
        return;
      }

      const unsubscribe = client.addEventListener((event) => {
      if (event.event === "node.liveview.preview.frame") {
        // SAFETY: Event payload is checked field-by-field before frame data is used.
        const payload = event.payload as LiveViewPayload;
        const selectedNodeId = activeNodeId();
        const previousFrame = frame();
        if (
          selectedNodeId === null ||
          payload?.nodeId !== selectedNodeId ||
          typeof payload.nodeId !== "string" ||
          typeof payload.sequence !== "number" ||
          !Number.isSafeInteger(payload.sequence) ||
          payload.sequence < 0 ||
          (previousFrame?.nodeId === payload.nodeId &&
            (payload.sequence as number) <= previousFrame.sequence) ||
          typeof payload.width !== "number" ||
          typeof payload.height !== "number" ||
          !Number.isSafeInteger(payload.width) ||
          !Number.isSafeInteger(payload.height) ||
          payload.width <= 0 ||
          payload.height <= 0 ||
          payload.width > 16384 ||
          payload.height > 16384 ||
          payload.mimeType !== "image/jpeg" ||
          typeof payload.data !== "string" ||
          payload.data.length === 0 ||
          payload.data.length > 250_000 ||
          !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(payload.data)
        ) {
          return;
        }

        setLastFrameAt(Date.now());
        setFrame({
          nodeId: payload.nodeId,
          sequence: payload.sequence,
          width: payload.width,
          height: payload.height,
          src: `data:image/jpeg;base64,${payload.data}`,
        });
        setStatus("Receiving live frames. Frames are not recorded.");
      } else if (event.event === "node.liveview.observation") {
        // SAFETY: Observation fields are checked before display and bounded below.
        const payload = event.payload as { text?: unknown; nodeId?: unknown } | undefined;
        const selectedNodeId = activeNodeId();
        if (
          selectedNodeId !== null &&
          payload?.nodeId === selectedNodeId &&
          typeof payload?.text === "string"
        ) {
          setObservation(payload.text.slice(0, 1500));
        }
      } else if (event.event === "node.liveview.status") {
        // SAFETY: Status fields are checked before they affect the selected device state.
        const payload = event.payload as { state?: unknown; nodeId?: unknown } | undefined;
        if (payload?.state === "started" && typeof payload.nodeId === "string") {
          setActiveNodeId(payload.nodeId);
          setFrame(null);
          setObservation("");
          setLastFrameAt(null);
          setStatus(`Live View started on device ${payload.nodeId}. Waiting for video frames…`);
        } else if (
          payload?.state === "stopped" &&
          (typeof payload.nodeId !== "string" || payload.nodeId === activeNodeId())
        ) {
          setFrame(null);
          setObservation("");
          setLastFrameAt(null);
          setActiveNodeId(null);
          setStatus("Live View stopped on the device.");
        }
      }
      });

      onCleanup(unsubscribe);
    },
  );

  return (
    <SettingsSection
      title="Live View"
      description="View the latest frames from a paired Android device while its owner has explicitly enabled screen sharing."
    >
      <div class="settings-stack">
        <p class="settings-row__desc" role="status">{frameIsStale() ? "Live frame is stale — the device has not sent a fresh frame for more than 5 seconds." : status()}</p>
        <Show when={frame()} fallback={<div class="settings-empty">No live frames received yet.</div>}>
          {(current) => (
            <div class="settings-stack" style={{ "max-width": "960px" }}>
              <img
                src={current().src}
                alt={`Live screen from device ${current().nodeId}`}
                style={{
                  display: "block",
                  width: "100%",
                  "max-height": "70vh",
                  "object-fit": "contain",
                  "background": "#09090b",
                  "border-radius": "12px",
                }}
              />
              <p class="settings-row__desc">
                Device {current().nodeId} · Frame {current().sequence} · {current().width} × {current().height}
              </p>
              <Show when={observation()}>
                <div class="settings-card">
                  <strong>Screen understanding</strong>
                  <p>{observation()}</p>
                </div>
              </Show>
            </div>
          )}
        </Show>
      </div>
    </SettingsSection>
  );
}
