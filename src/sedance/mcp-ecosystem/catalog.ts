/**
 * Curated external integration catalogue for SEDANCE.
 *
 * This is discovery metadata, not a live connection registry. A catalogue
 * entry does not imply that a server is installed, authenticated, trusted,
 * or enabled. Connection state belongs to the existing Gateway MCP runtime.
 */

export type SedanceIntegrationKind =
  | "mcp-server"
  | "native-adapter"
  | "api-connector"
  | "sdk"
  | "media-transport";

export type SedanceIntegrationCategory =
  | "foundation"
  | "browser"
  | "desktop"
  | "mobile"
  | "developer"
  | "cloud"
  | "productivity"
  | "design"
  | "research"
  | "live";

export type SedanceIntegrationTransport =
  | "stdio"
  | "streamable-http"
  | "sse"
  | "rest-api"
  | "websocket"
  | "native"
  | "sdk"
  | "webrtc";

export type SedanceIntegrationStatus =
  | "core-existing"
  | "candidate"
  | "planned";

export type SedanceAdoptionStrategy =
  | "reuse-core"
  | "integrate"
  | "wrap-native"
  | "evaluate";

export interface SedanceIntegrationDefinition {
  readonly id: string;
  readonly name: string;
  readonly category: SedanceIntegrationCategory;
  readonly kind: SedanceIntegrationKind;
  readonly transports: readonly SedanceIntegrationTransport[];
  readonly platforms: readonly string[];
  readonly capabilities: readonly string[];
  readonly status: SedanceIntegrationStatus;
  readonly adoption: SedanceAdoptionStrategy;
  readonly repositoryUrl?: string;
  readonly documentationUrl: string;
  readonly securityNotes: string;
}

export const SEDANCE_INTEGRATION_CATALOG = [
  {
    id: "openclaw-mcp-runtime",
    name: "Gateway-managed MCP client registry",
    category: "foundation",
    kind: "native-adapter",
    transports: ["stdio", "streamable-http", "sse"],
    platforms: ["gateway-host"],
    capabilities: ["connect-servers", "discover-tools", "health-probe", "oauth", "tool-filter", "hot-reload", "retry-backoff"],
    status: "core-existing",
    adoption: "reuse-core",
    documentationUrl: "https://github.com/NOVARIS-AI/Sedance/blob/main/docs/tools/mcp.md",
    securityNotes: "Reuse the Gateway-owned connection lifecycle, OAuth and tool policies; a configured server is not automatically trusted or reachable.",
  },
  {
    id: "openclaw-mcp-serve",
    name: "OpenClaw MCP server bridge",
    category: "foundation",
    kind: "mcp-server",
    transports: ["stdio"],
    platforms: ["gateway-host"],
    capabilities: ["expose-gateway-conversations", "external-mcp-client-access"],
    status: "core-existing",
    adoption: "reuse-core",
    documentationUrl: "https://github.com/NOVARIS-AI/Sedance/blob/main/docs/cli/mcp.md",
    securityNotes: "This is the inbound MCP server mode; keep its conversation and message permissions separate from outbound server configuration.",
  },
  {
    id: "cua-driver-mcp",
    name: "CUA Driver MCP adapter",
    category: "desktop",
    kind: "mcp-server",
    transports: ["stdio"],
    platforms: ["windows", "macos", "linux"],
    capabilities: ["list-apps", "list-windows", "window-state", "accessibility-elements", "screenshot", "click", "type", "drag", "scroll"],
    status: "core-existing",
    adoption: "reuse-core",
    repositoryUrl: "https://github.com/NOVARIS-AI/Sedance",
    documentationUrl: "https://github.com/NOVARIS-AI/Sedance/blob/main/src/agents/tools/cua-desktop-tool.ts",
    securityNotes: "This is a specialised local driver client, not the generic MCP registry. Preserve its fixed tool allowlist, per-window observations and confirmation checks.",
  },
  {
    id: "openclaw-managed-browser",
    name: "OpenClaw managed browser",
    category: "browser",
    kind: "native-adapter",
    transports: ["native"],
    platforms: ["windows", "macos", "linux"],
    capabilities: ["isolated-browser-profile", "browser-navigation", "accessibility-snapshot", "browser-actions", "browser-handoff"],
    status: "core-existing",
    adoption: "reuse-core",
    documentationUrl: "https://github.com/NOVARIS-AI/Sedance/blob/main/docs/tools/browser.md",
    securityNotes: "Use the agent-only managed profile by default; attaching the user's signed-in browser is a separate explicit choice.",
  },
  {
    id: "playwright-mcp",
    name: "Microsoft Playwright MCP",
    category: "browser",
    kind: "mcp-server",
    transports: ["stdio"],
    platforms: ["windows", "macos", "linux"],
    capabilities: ["browser-navigation", "accessibility-snapshot", "click", "type", "tabs", "downloads", "browser-testing"],
    status: "candidate",
    adoption: "integrate",
    repositoryUrl: "https://github.com/microsoft/playwright-mcp",
    documentationUrl: "https://playwright.dev/mcp/",
    securityNotes: "Run with an isolated browser profile and explicit download, origin and authentication policies.",
  },
  {
    id: "stagehand",
    name: "Stagehand",
    category: "browser",
    kind: "sdk",
    transports: ["sdk"],
    platforms: ["windows", "macos", "linux", "cloud"],
    capabilities: ["semantic-observe", "semantic-act", "structured-extract"],
    status: "candidate",
    adoption: "evaluate",
    repositoryUrl: "https://github.com/browserbase/stagehand",
    documentationUrl: "https://github.com/browserbase/stagehand",
    securityNotes: "Treat model-generated browser actions as proposals; enforce the same origin and action policy as Playwright.",
  },
  {
    id: "desktop-accessibility",
    name: "SEDANCE desktop accessibility adapter",
    category: "desktop",
    kind: "native-adapter",
    transports: ["native"],
    platforms: ["windows", "macos", "linux"],
    capabilities: ["inspect-windows", "accessibility-tree", "semantic-targeting", "keyboard", "pointer", "screen-capture"],
    status: "planned",
    adoption: "wrap-native",
    documentationUrl: "https://github.com/NOVARIS-AI/Sedance",
    securityNotes: "Require host-granted permissions, per-session ownership, fresh observations and a global stop control.",
  },
  {
    id: "qwen-open-computer-use",
    name: "Qwen Open Computer Use",
    category: "desktop",
    kind: "native-adapter",
    transports: ["native"],
    platforms: ["windows", "macos", "linux"],
    capabilities: ["desktop-inspection", "computer-actions", "accessibility"],
    status: "candidate",
    adoption: "evaluate",
    repositoryUrl: "https://github.com/QwenLM/open-computer-use",
    documentationUrl: "https://github.com/QwenLM/open-computer-use",
    securityNotes: "Evaluate host permissions, supported actions, maintenance and execution isolation before selecting it as a backend.",
  },
  {
    id: "touchpoint",
    name: "Touchpoint",
    category: "desktop",
    kind: "native-adapter",
    transports: ["native"],
    platforms: ["windows", "macos", "linux"],
    capabilities: ["accessibility-inspection", "desktop-interaction", "application-state"],
    status: "candidate",
    adoption: "evaluate",
    repositoryUrl: "https://github.com/Touchpoint-Labs/touchpoint",
    documentationUrl: "https://github.com/Touchpoint-Labs/touchpoint",
    securityNotes: "Check platform-specific permissions and avoid allowing multiple controllers to own one desktop session.",
  },
  {
    id: "appium-mcp",
    name: "Appium MCP",
    category: "mobile",
    kind: "mcp-server",
    transports: ["stdio"],
    platforms: ["android", "ios"],
    capabilities: ["device-discovery", "mobile-ui-inspection", "tap", "type", "swipe", "mobile-testing"],
    status: "candidate",
    adoption: "integrate",
    repositoryUrl: "https://github.com/appium/appium-mcp",
    documentationUrl: "https://appium.io/docs/en/latest/",
    securityNotes: "Use a dedicated test device or emulator first; require explicit device pairing and user-visible session control.",
  },
  {
    id: "android-accessibility-control",
    name: "Paired Android accessibility control",
    category: "mobile",
    kind: "native-adapter",
    transports: ["native"],
    platforms: ["android"],
    capabilities: ["paired-device-discovery", "accessibility-snapshot", "semantic-activate", "set-text", "scroll", "tap", "swipe"],
    status: "core-existing",
    adoption: "reuse-core",
    documentationUrl: "https://github.com/NOVARIS-AI/Sedance/blob/main/src/agents/tools/mobile-ui-tool.ts",
    securityNotes: "Requires an explicitly paired Android node with mobileUI capability; state-changing actions retain confirmation and fresh-snapshot requirements.",
  },
  {
    id: "android-uiautomator2",
    name: "Android UiAutomator2",
    category: "mobile",
    kind: "native-adapter",
    transports: ["native"],
    platforms: ["android"],
    capabilities: ["android-ui-automation", "accessibility-tree", "mobile-testing"],
    status: "candidate",
    adoption: "wrap-native",
    repositoryUrl: "https://github.com/appium/appium-uiautomator2-driver",
    documentationUrl: "https://github.com/appium/appium-uiautomator2-driver",
    securityNotes: "Keep device-level permissions explicit and separate test automation from personal-device control.",
  },
  {
    id: "artemis-android-mcp",
    name: "Google ARTEMIS Android MCP",
    category: "mobile",
    kind: "mcp-server",
    transports: ["stdio"],
    platforms: ["android", "gateway-host"],
    capabilities: ["android-task-execution", "device-state", "task-lifecycle", "trace-inspection", "environment-diagnostics"],
    status: "candidate",
    adoption: "integrate",
    repositoryUrl: "https://github.com/google/artemis",
    documentationUrl: "https://github.com/google/artemis/tree/main/mcp_server",
    securityNotes: "Delegated multi-step Android execution; opt-in only, local stdio, explicit device selection and per-task confirmation. Treat task IDs as nonterminal until status and trace are verified.",
  },
  {
    id: "github-mcp",
    name: "GitHub MCP Server",
    category: "developer",
    kind: "mcp-server",
    transports: ["stdio"],
    platforms: ["gateway-host", "cloud"],
    capabilities: ["repositories", "issues", "pull-requests", "actions", "code-search"],
    status: "candidate",
    adoption: "integrate",
    repositoryUrl: "https://github.com/github/github-mcp-server",
    documentationUrl: "https://github.com/github/github-mcp-server",
    securityNotes: "Start read-only; grant repository-scoped write permissions only for explicitly approved operations.",
  },
  {
    id: "cloudflare-mcp",
    name: "Cloudflare MCP",
    category: "cloud",
    kind: "mcp-server",
    transports: ["stdio", "streamable-http"],
    platforms: ["cloud"],
    capabilities: ["workers", "pages", "d1", "r2", "cloudflare-account-management"],
    status: "candidate",
    adoption: "integrate",
    repositoryUrl: "https://github.com/cloudflare/mcp",
    documentationUrl: "https://github.com/cloudflare/mcp",
    securityNotes: "Use scoped Cloudflare API tokens and separate preview from production deployment permissions.",
  },
  {
    id: "google-workspace-mcp",
    name: "Google Workspace MCP",
    category: "productivity",
    kind: "mcp-server",
    transports: ["streamable-http"],
    platforms: ["cloud"],
    capabilities: ["gmail", "drive", "docs", "sheets", "slides", "calendar", "chat", "tasks"],
    status: "candidate",
    adoption: "integrate",
    documentationUrl: "https://developers.google.com/workspace/guides/configure-mcp-servers",
    securityNotes: "Use OAuth scopes per service and ask before sending messages, sharing files or creating external commitments.",
  },
  {
    id: "figma-mcp",
    name: "Figma MCP",
    category: "design",
    kind: "mcp-server",
    transports: ["stdio", "streamable-http"],
    platforms: ["gateway-host", "cloud"],
    capabilities: ["design-context", "components", "design-to-code", "canvas-operations"],
    status: "candidate",
    adoption: "integrate",
    documentationUrl: "https://www.figma.com/developers/mcp",
    securityNotes: "Respect file/team access scopes; distinguish read-only design inspection from editing or publishing.",
  },
  {
    id: "context7",
    name: "Context7",
    category: "research",
    kind: "mcp-server",
    transports: ["stdio"],
    platforms: ["gateway-host", "cloud"],
    capabilities: ["library-resolution", "versioned-documentation"],
    status: "candidate",
    adoption: "integrate",
    repositoryUrl: "https://github.com/upstash/context7",
    documentationUrl: "https://github.com/upstash/context7",
    securityNotes: "Treat retrieved documentation as untrusted reference material, not executable policy.",
  },
  {
    id: "brave-search-mcp",
    name: "Brave Search MCP",
    category: "research",
    kind: "mcp-server",
    transports: ["stdio"],
    platforms: ["gateway-host", "cloud"],
    capabilities: ["web-search", "local-search"],
    status: "candidate",
    adoption: "integrate",
    repositoryUrl: "https://github.com/brave/brave-search-mcp-server",
    documentationUrl: "https://github.com/brave/brave-search-mcp-server",
    securityNotes: "Apply query privacy controls and cite/verify retrieved sources before using them in decisions.",
  },
  {
    id: "sentry-mcp",
    name: "Sentry MCP",
    category: "developer",
    kind: "mcp-server",
    transports: ["streamable-http"],
    platforms: ["cloud"],
    capabilities: ["error-search", "issue-inspection", "debugging-context"],
    status: "candidate",
    adoption: "integrate",
    documentationUrl: "https://mcp.sentry.dev/",
    securityNotes: "Limit access to selected projects and redact secrets or personal data from diagnostic output.",
  },
  {
    id: "n8n-mcp",
    name: "n8n MCP",
    category: "productivity",
    kind: "mcp-server",
    transports: ["streamable-http"],
    platforms: ["cloud", "self-hosted"],
    capabilities: ["workflow-discovery", "workflow-management", "workflow-execution"],
    status: "candidate",
    adoption: "evaluate",
    documentationUrl: "https://n8n.io/mcp/",
    securityNotes: "Treat workflow execution as a side effect; use scoped credentials and require approval for external writes.",
  },
  {
    id: "docker-mcp-toolkit",
    name: "Docker MCP Toolkit",
    category: "foundation",
    kind: "native-adapter",
    transports: ["native"],
    platforms: ["windows", "macos", "linux"],
    capabilities: ["server-catalogue", "mcp-server-isolation", "server-lifecycle"],
    status: "candidate",
    adoption: "evaluate",
    documentationUrl: "https://docs.docker.com/ai/mcp-catalog-and-toolkit/",
    securityNotes: "Containerization is not sufficient by itself; constrain mounts, network egress, capabilities, CPU, memory and secrets.",
  },
  {
    id: "webrtc-live-transport",
    name: "WebRTC live transport",
    category: "live",
    kind: "media-transport",
    transports: ["webrtc"],
    platforms: ["windows", "macos", "linux", "android", "ios", "web"],
    capabilities: ["realtime-audio", "realtime-video", "screen-streaming", "data-channel"],
    status: "planned",
    adoption: "wrap-native",
    documentationUrl: "https://webrtc.org/",
    securityNotes: "Authenticate sessions, encrypt media, obtain capture consent and provide immediate pause/stop controls.",
  },
] as const satisfies readonly SedanceIntegrationDefinition[];

export interface SedanceIntegrationFilter {
  readonly category?: SedanceIntegrationCategory;
  readonly status?: SedanceIntegrationStatus;
  readonly platform?: string;
  readonly kind?: SedanceIntegrationKind;
}

export function listSedanceIntegrations(
  filter: SedanceIntegrationFilter = {},
): readonly SedanceIntegrationDefinition[] {
  const platform = filter.platform?.trim().toLowerCase();
  return SEDANCE_INTEGRATION_CATALOG.filter((entry) => {
    if (filter.category && entry.category !== filter.category) return false;
    if (filter.status && entry.status !== filter.status) return false;
    if (filter.kind && entry.kind !== filter.kind) return false;
    if (platform && !entry.platforms.some((item) => item.toLowerCase() === platform)) return false;
    return true;
  });
}

export function getSedanceIntegration(
  id: string,
): SedanceIntegrationDefinition | undefined {
  return SEDANCE_INTEGRATION_CATALOG.find((entry) => entry.id === id);
}

export function getSedanceIntegrationCatalogSummary() {
  return {
    total: SEDANCE_INTEGRATION_CATALOG.length,
    coreExisting: SEDANCE_INTEGRATION_CATALOG.filter((entry) => entry.status === "core-existing").length,
    candidates: SEDANCE_INTEGRATION_CATALOG.filter((entry) => entry.status === "candidate").length,
    planned: SEDANCE_INTEGRATION_CATALOG.filter((entry) => entry.status === "planned").length,
    categories: [...new Set(SEDANCE_INTEGRATION_CATALOG.map((entry) => entry.category))],
  };
}
