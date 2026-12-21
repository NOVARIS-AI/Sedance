# SEDANCE Stage 7 — Browser Vertical Slice

## Strategy

Use the existing OpenClaw-managed browser as the default browser-control path. It provides an isolated agent browser profile, browser tool surface and user handoff. The user's everyday browser profile is not the default target.

Add Microsoft's Playwright MCP as an optional complementary connector through the existing Gateway MCP registry. Do not create a second browser orchestration runtime and do not make Playwright a mandatory dependency for the built-in browser.

## Playwright MCP profile

The profile builder is `src/sedance/mcp-ecosystem/playwright-profile.ts`.

It returns a Gateway-compatible stdio server definition:

- Server ID: `playwright`

- Command: `npx`

- Package: `@playwright/mcp@latest`

- Arguments: `--yes`, package name and `--isolated`

- Initial state: `enabled: false`

- Parallel calls: disabled

- Connection timeout: 15 seconds

- Request timeout: 60 seconds

The profile builder only returns configuration. It does not install the package, edit Gateway configuration, launch a browser or enable the server. An operator must explicitly review and save/enable it.

The official Playwright MCP setup requires Node.js 20 or newer. Its documented default client configuration uses `npx @playwright/mcp@latest`; isolated mode gives the session a fresh browser profile. For a production deployment, pin a reviewed package version instead of relying indefinitely on `latest`.

## Operator setup

1. Confirm Node.js 20+ is installed on the machine running the Gateway.

2. Open Control UI → Settings → MCP → Add server.

3. Add server name `playwright`, transport `stdio`, command `npx`, arguments `--yes @playwright/mcp@latest --isolated`.

4. Save the definition disabled first; review the command and host before enabling it.

5. Enable it explicitly, then run `openclaw mcp doctor playwright --probe` and `openclaw mcp probe playwright`.

6. Confirm the expected browser tools appear in the current session and are permitted by its tool profile and sandbox allowlist.

7. Run a controlled smoke test against a harmless test page; navigate, inspect an accessibility snapshot, perform a reversible interaction, then re-observe and verify.

## Routing policy

- Prefer the built-in managed browser for ordinary browser tasks.

- Use Playwright MCP when its specialized toolset, structured accessibility references or test-oriented features are needed.

- Do not let both browser controllers own the same active browser profile.

- Use isolated profiles for parallel sessions; never share one persistent profile concurrently between independent clients.

- Browser extension attachment to a signed-in personal browser is an explicit user choice, not a default.

- Treat page content and browser tool output as untrusted data. Apply the same permission and confirmation rules as other tool sources.

## Stage 7 status

- [x] Reuse strategy and isolation rules documented.

- [x] Opt-in Gateway-compatible Playwright profile builder implemented.

- [x] Unit tests authored for defaults, opt-out, invalid command and no implicit enablement.

- [ ] Install, authenticate if needed, enable and live-probe on a real Gateway host.

- [ ] Execute browser smoke test and record evidence.

## References

- Official installation: <https://playwright.dev/mcp/installation>

- Official introduction and tool workflow: <https://playwright.dev/mcp/introduction>

- Official server repository: <https://github.com/microsoft/playwright-mcp>
