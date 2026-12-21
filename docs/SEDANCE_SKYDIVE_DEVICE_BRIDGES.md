---
title: "SEDANCE Skydive-style device bridges"
summary: "Reuse ScreenMCP for Android and desktop device access, and openSkydive for a supervised desktop overlay."
read_when:
  - Integrating computer-use into SEDANCE
  - Setting up Android or desktop device bridges
---

# SEDANCE Skydive-style device bridges

SEDANCE should reuse existing software rather than reimplement screen capture, accessibility and pointer drivers.

## Selected upstreams

| Component | Role | Platforms | License |
| --- | --- | --- | --- |
| [ScreenMCP](https://github.com/shimondoodkin/screenmcp) | Device connection, accessibility tree, screenshots and input over MCP | Android and Windows stable; Linux and macOS beta | MIT |
| [openSkydive](https://github.com/ThinkFlowLab/openSkydive) | Desktop overlay, guided computer use and supervised MCP actions | macOS, Windows and Linux/X11 | Apache-2.0 |

The exact upstream commits are recorded in [device-bridges.lock.json](../scripts/sedance-device-bridges/device-bridges.lock.json). Update pins only after reviewing upstream changes and licenses.

## Clone pinned upstreams

From the SEDANCE repository root:

\`\`\`bash
node scripts/sedance-device-bridges/clone-upstreams.mjs --dry-run
node scripts/sedance-device-bridges/clone-upstreams.mjs
\`\`\`

The script clones the two repositories into \`~/.sedance/device-bridges\` (override with \`SEDANCE_DEVICE_BRIDGES_DIR\`) and checks out exact commit SHAs. It does not install dependencies, run build scripts, launch applications, or execute upstream code. It refuses to overwrite a non-Git directory, a checkout with local changes, or a checkout with a different origin.

Install/build each upstream app separately using its own official instructions. Verify downloaded installers against the upstream release checksums where provided.

## Runtime topology

- **Android phone:** install the ScreenMCP Android client. It connects to the self-hosted ScreenMCP worker over the network and exposes the device to its MCP server.
- **Windows/Linux/macOS desktop:** ScreenMCP can expose supported desktop input/accessibility features. openSkydive adds the richer desktop overlay and its own approval/stop interaction.
- **SEDANCE:** connects to both MCP servers through its existing \`mcp.servers\` configuration and exposes only the allow-listed tools to approved agents.

For the first integration test, run the SEDANCE Gateway and both MCP endpoints on the same trusted computer/network. openSkydive's MCP server is a local stdio process that talks to the running openSkydive app. ScreenMCP's MCP endpoint is Streamable HTTP at \`/api/mcp\`; its Worker and MCP server must be reachable by the phone and by SEDANCE.

If SEDANCE Gateway is hosted elsewhere, do not expose these endpoints to the public internet. Use a private VPN or authenticated private network with TLS and firewall restrictions. A loopback URL only works when the Gateway and MCP server share the same host.

## ScreenMCP self-hosted setup

Follow the upstream [self-hosting guide](https://github.com/shimondoodkin/screenmcp#quick-start-self-hosted--open-source) and [architecture notes](https://github.com/shimondoodkin/screenmcp/blob/main/docs/architecture.md).

The self-hosted server uses two different secrets:
- \`[user].id\`: device registration/connection token for the Android or desktop client.
- \`[auth].api_keys\`: controller token used by SEDANCE's MCP connection.

Do not reuse one token for both roles. Keep the config file private. On the phone, enter the self-hosted server URL and device token, enable the Accessibility service, and approve Android's screen-capture prompt. These permissions must remain visible and revocable by the device owner.

A LAN setup needs the phone and host on the same trusted Wi-Fi, with the ScreenMCP server/worker bound to an address reachable from the phone. Use the host's LAN address in the phone's server settings; \`127.0.0.1\` on the phone points to the phone itself.

## SEDANCE MCP configuration

Merge the following entries into the existing \`mcp.servers\` object in \`~/.openclaw/openclaw.json\`. Do not replace the user's existing configuration. Replace placeholders with local values; never commit real tokens.

\`\`\`json5
{
  mcp: {
    servers: {
      screenmcp: {
        enabled: true,
        url: "http://127.0.0.1:3000/api/mcp",
        transport: "streamable-http",
        headers: {
          Authorization: "Bearer REPLACE_WITH_SCREENMCP_CONTROLLER_API_KEY",
        },
        supportsParallelToolCalls: false,
        requestTimeoutMs: 60000,
        toolFilter: {
          include: [
            "list_devices", "screenshot", "ui_tree",
            "click", "long_click", "scroll", "drag", "type",
            "get_text", "back", "home", "recents",
          ],
        },
      },
      openSkydive: {
        enabled: true,
        command: "/absolute/path/to/openskydive",
        args: ["--mcp"],
        transport: "stdio",
        supportsParallelToolCalls: false,
        requestTimeoutMs: 600000,
        toolFilter: {
          include: [
            "begin", "observe", "act", "finish",
            "run_task", "set_mode", "task_status", "stop",
          ],
        },
      },
    },
  },
}
\`\`\`

For openSkydive, use the installed executable path for the host OS:
- macOS: \`/Applications/openSkydive.app/Contents/MacOS/openskydive\`
- Windows: the full path to \`%LOCALAPPDATA%\\openSkydive\\openskydive.exe\` (write the expanded absolute path; do not rely on environment-variable expansion).
- Linux: \`/usr/bin/openskydive\`

In openSkydive, enable **Settings → Privacy and safety → Let other agents use openSkydive (MCP)**. Keep its Allow/Skip prompts and Esc-Esc stop behavior enabled.

The ScreenMCP allow-list intentionally excludes camera, clipboard mutation, audio playback, elevation and other nonessential tools. Add tools only after reviewing their behavior and approval requirements.

## SEDANCE safety boundary

MCP connectivity does not grant imported Agentic Hub definitions permission to use devices. The SEDANCE Gateway must preserve caller/session identity and apply its normal tool policy. Require user confirmation before sending messages, sharing files, submitting forms, making purchases/payments, deleting data, or changing security/account settings. Stop on user input, lost device connection, expired approval, or an uncertain target. Do not run computer-use tasks from untrusted imported agent text without an explicitly approved native-agent mapping.

## First end-to-end acceptance test

1. Start the self-hosted ScreenMCP Worker and MCP server.
2. Connect the Android client and confirm it appears in \`list_devices\`.
3. Connect openSkydive on the desktop and verify its MCP tools appear in SEDANCE.
4. Ask SEDANCE to observe each device and report the visible screen state without changing anything.
5. In a second, supervised test, perform one harmless action (for example, open a non-sensitive settings screen), then verify the result and stop controls.
6. Confirm that a denied or cancelled action does not trigger a retry or dependent Agentic Hub task.

This is the integration path and configuration baseline; it is not proof that the user's local apps are installed or that a live device session has already been tested.
