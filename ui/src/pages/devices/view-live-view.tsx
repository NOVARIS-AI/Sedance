import { createEffect, createSignal, onCleanup, Show } from "solid-js";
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
  const [status, setStatus] = createSignal("Waiting for a paired device to start Live View.");

  createEffect(() => {
    const client = props.client;
    setFrame(null);
    setObservation("");
    if (!client) {
      setStatus("Connect to the SEDANCE Gateway to receive Live View.");
      return;
    }
    setStatus("Connected. Authorizing the session event stream…");
    let active = true;
    // Live View frames are broadcast on node-scoped session channels. The
    // Gateway's sessions.subscribe RPC is the supported Control UI entry point
    // for receiving those session-scoped events; never bypass it with a raw
    // socket or a broader unauthenticated event path.
    const unsubscribe = client.addEventListener((event) => {
      if (event.event === "node.liveview.preview.frame") {
        const payload = event.payload as LiveViewPayload;
        if (
          typeof payload?.nodeId !== "string" ||
          !Number.isSafeInteger(payload.sequence) ||
          !Number.isSafeInteger(payload.width) ||
          !Number.isSafeInteger(payload.height) ||
          payload.mimeType !== "image/jpeg" ||
          typeof payload.data !== "string" ||
          payload.data.length === 0 ||
          payload.data.length > 250_000 ||
          !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(payload.data)
        ) return;
        setFrame({
          nodeId: payload.nodeId,
          sequence: payload.sequence as number,
          width: payload.width as number,
          height: payload.height as number,
          src: `data:image/jpeg;base64,${payload.data}`,
        });
        setStatus("Receiving live frames. Frames are not recorded.");
      } else if (event.event === "node.liveview.observation") {
        const payload = event.payload as { text?: unknown } | undefined;
        if (typeof payload?.text === "string") setObservation(payload.text.slice(0, 1500));
      } else if (event.event === "node.liveview.status") {
        const payload = event.payload as { state?: unknown } | undefined;
        if (payload?.state === "stopped") {
          setFrame(null);
          setObservation("");
          setStatus("Live View stopped on the device.");
        }
      }
    });
    void client.request<{ subscribed?: boolean }>("sessions.subscribe", {})
      .then((result) => {
        if (!active) return;
        if (result?.subscribed === true) {
          setStatus("Session event stream ready. Start screen sharing from the paired Android device.");
        } else {
          setStatus("Gateway did not confirm the session event subscription.");
        }
      })
      .catch(() => {
        if (active) {
          setStatus("Could not subscribe to device session events. Check the Gateway connection and operator read permission.");
        }
      });
    onCleanup(() => {
      active = false;
      unsubscribe();
    });
  });

  return (
    <SettingsSection
      title="Live View"
      description="View the latest frames from a paired Android device while its owner has explicitly enabled screen sharing."
    >
      <div class="settings-stack">
        <p class="settings-row__desc" role="status">{status()}</p>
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
