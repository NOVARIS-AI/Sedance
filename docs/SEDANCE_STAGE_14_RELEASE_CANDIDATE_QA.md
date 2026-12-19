# SEDANCE Stage 14 — Release Candidate QA Checklist

## Focused test command

Run from a complete repository checkout:

```bash
node scripts/run-vitest.mjs run --config test/vitest/vitest.unit.config.ts \
  src/sedance/mcp-ecosystem/catalog.test.ts \
  src/sedance/mcp-ecosystem/capability-contract.test.ts \
  src/sedance/mcp-ecosystem/playwright-profile.test.ts \
  src/sedance/mcp-ecosystem/developer-cloud-profiles.test.ts \
  src/sedance/mcp-ecosystem/productivity-design-research-profiles.test.ts \
  src/sedance/mcp-ecosystem/profile-validation.test.ts \
  src/sedance/mcp-ecosystem/artemis-profile.test.ts \
  src/sedance/mcp-ecosystem/artemis-task-contract.test.ts \
  src/sedance/computer-use-loop/run-goal.test.ts \
  src/sedance/computer-use-loop/run-computer-goal.test.ts \
  src/sedance/computer-use-loop/adapters-and-safety.test.ts \
  src/sedance/computer-use-loop/runtime-llm.test.ts \
  src/agents/tools/computer-goal-tool.test.ts \
  src/agents/tools/android-ui-step-tool.test.ts \
  src/agents/tools/mobile-ui-tool.test.ts \
  src/sedance/live/live-session-controller.test.ts \
  src/sedance/workflows/workflow-run-controller.test.ts
```

Then run the repository's focused checks:

```bash
pnpm lint
pnpm check
pnpm tsgo:test:root
```

These commands have not been executed by the remote GitHub file-editing session. Record actual exit codes and logs from a real checkout before declaring a pass.

## Required live integration tests

- [ ] ARTEMIS focused workflow: profile schema, explicit device targeting, task lifecycle contracts, lint and root type-check.
- [ ] Gateway MCP doctor/probe for ARTEMIS on a controlled host; keep the profile disabled until Gateway approval enforcement and a dedicated emulator test pass.
- [ ] Gateway MCP doctor/probe for Playwright.
- [ ] GitHub MCP Docker OAuth login and read-only enforcement.
- [ ] Cloudflare MCP per-requester OAuth and scoped account access.
- [ ] Context7 OAuth and documentation retrieval.
- [ ] Figma remains disabled until provider approval for SEDANCE.
- [ ] Google Workspace OAuth client setup and elicitation/approval round-trip.
- [ ] Desktop computer-goal test on at least one supported host; screenshot-aware planning remains a known gap.
- [ ] Android supervised one-action-per-turn interaction on a paired test device/emulator: approve, decline, second-action rejection, timeout, stale target, disconnect and user takeover.
- [ ] Verify direct model-facing state-changing `mobile_ui` act calls are rejected in every session, including calls that attempt `confirmed: true`; only the private post-approval path may dispatch.
- [ ] Complete Android Accessibility API policy, disclosure, consent and Play Console declaration review. Do not release an autonomous multi-step AI planner over this API.
- [ ] Live-session screen/microphone consent, WebRTC disconnect, interruption and global stop.
- [ ] Workflow restart recovery, idempotency and ambiguous side-effect reconciliation.

## Security release gates

- [ ] No secrets or OAuth tokens appear in logs, prompts, catalogue metadata or test snapshots.
- [ ] External MCP servers remain disabled until reviewed and explicitly enabled.
- [ ] GitHub profile remains read-only by default.
- [ ] Figma and Google Workspace provider restrictions are honored.
- [ ] Sensitive desktop/mobile actions fail closed without the owning runtime's approval.
- [ ] Untrusted web/app/document content cannot modify system policy.
- [ ] One controller owns each live computer/device session.
- [ ] Stop/cancel reaches active tasks, child tasks and media sessions.
- [ ] Workflow retries are blocked for non-idempotent side effects unless a provider idempotency key is supported.

## Release decision

Do not call this a production release until all unit/type checks and required host/provider integration tests have real evidence. The current branch is an implementation sprint branch and has not been merged into `main` or deployed.
