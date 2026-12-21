# SEDANCE — Phase 1 Repository & Foundation Audit

**Date:** 2026-12-16  
**Repository:** <https://github.com/NOVARIS-AI/Sedance>  
**Branch reviewed:** `main`  
**Head observed:** `edad4740d08645edad4d91d992d42fe0b6d418d0`  
**Audit type:** Static repository review through GitHub file and commit APIs. No source files were changed in this phase other than this audit record; no build, test suite, dependency install, or live deployment was run.

## Executive decision

SEDANCE already contains the OpenClaw foundation. Its README, package manifest, licence, contributor guide, security policy, architecture documentation, Android/iOS app documentation, and recent commit history all identify it as the OpenClaw codebase. The package manifest still names the package `openclaw` and points its repository URL at `openclaw/openclaw`.

**Decision: retain this repository as the core. Do not re-clone OpenClaw or merge other agent frameworks into the root.** Future capabilities should be evaluated as plugins, adapters, or separately operated services, with the smallest possible integration surface.

## 1. Repository identity and provenance

- Repository: `NOVARIS-AI/Sedance`, public, default branch `main`.

- The README begins with the OpenClaw project identity and describes its Gateway, channels, tools, skills, plugins, and companion nodes.

- `package.json` reports package name `openclaw`, version `2026.12.12`, and upstream repository `<https://github.com/openclaw/openclaw.git`.>

- Recent commits on SEDANCE's `main` contain upstream OpenClaw commit subjects and references. The latest observed head was `edad4740...`.

- The GitHub repository metadata returned a size field of `23490015`. This is unusually large and needs a separate storage/object and clone-size investigation before planning local builds. It is not treated here as a verified working-copy size.

**Finding:** the repository is an active OpenClaw-derived foundation, not a blank SEDANCE application. Product branding, packaging, and update identity have not yet been separated from upstream identity.

## 2. Licence and attribution

- Root `LICENSE` is MIT and names OpenClaw Foundation, copyright 2026.

- `THIRD_PARTY_NOTICES.md` records additional notices for incorporated or adapted third-party code.

- The repository has a `.gitattributes` rule to preserve selected upstream source and licence bytes.

**Required control:** preserve the upstream MIT notice and all third-party notices. Any SEDANCE-specific branding or modifications must not remove original attribution. Before bundling another project, review its exact licence and any bundled-code notices independently.

## 3. Existing architecture and capabilities

The reviewed architecture documentation describes:

- A long-running Gateway as the control plane for sessions, tools, events, and channel connections.

- A WebSocket protocol for control-plane clients and device nodes.

- Device pairing and explicit node capabilities/commands.

- A Control UI, CLI, TUI, messaging channels, tools, skills, and a plugin system.

- Existing hosted and local model-provider support, described in the README.

This is a strong integration point: prefer the existing Gateway protocol and plugin SDK over introducing a second agent runtime or a parallel tool system.

## 4. Mobile foundation

The repository contains documented Android and iOS companion applications.

- Android connects to a Gateway as a companion node and documents chat, voice, approvals, screen/device-aware features, and pairing.

- iOS connects to a Gateway as a node and documents chat, voice, approvals, sharing, and device-aware automation.

- The architecture keeps the Gateway as the central runtime; mobile apps are companion clients/nodes, not a replacement for the Gateway host.

**Implication:** SEDANCE can build on the existing mobile companion foundation. A phone-first product still needs a reachable Gateway host or remote execution environment; the phone alone is not the assumed full runtime.

## 5. Build and workspace characteristics

- The repository is a pnpm workspace with root, `ui`, `packages/*`, `extensions/*`, `examples/*`, and `tools/solid-lint`.

- The contributor guide calls for `pnpm install --frozen-lockfile`; the README explicitly says plain root `npm install` is unsupported.

- The workspace config uses isolated linking and package-build controls.

- The root `.gitignore` lists `pnpm-lock.yaml` as ignored. Whether a lockfile is nevertheless tracked must be checked in a dedicated tree/status review before any dependency changes.

- The CI workflow supports normal CI and manual validation options, including an Android lane. Workflow configuration alone does not prove that the current branch has passed CI.

**Validation gap:** no dependency install, unit tests, type checks, Android build, iOS build, or CI run was performed during this static audit.

## 6. Security and deployment constraints

The checked-in security documentation makes several important boundaries explicit:

- OpenClaw is designed around one trusted operator/team boundary per Gateway; it is not a hostile multi-tenant isolation boundary for mutually adversarial users sharing one Gateway.

- Tool sandboxing is off by default. When enabled, it moves tool execution into a sandbox; the Gateway process remains on the host.

- The security guide recommends auditing configuration before exposing a Gateway beyond local access.

- The project security policy treats shared-agent operation as a trust decision, not as per-user isolation.

**SEDANCE requirement:** do not expose a shared Gateway to unrelated users or treat session visibility as authorization. Before any hosted or multi-user deployment, design separate trust boundaries, authentication, per-user credential ownership, approval policies, and isolated execution. Keep remote access disabled until those controls are tested.

## 7. Risks and decisions

| Area | Finding | Decision |
| --- | --- | --- |
| Core runtime | OpenClaw already supplies the central Gateway and agent foundation | Keep it; avoid a second runtime |
| Branding | Package and docs still use OpenClaw identity | Plan a careful SEDANCE identity layer without stripping attribution |
| Integrations | Existing plugin/extension surfaces are available | Prefer plugin or adapter integration |
| Mobile | Android and iOS companion apps are present | Reuse; validate builds later |
| Hosting | Gateway is a long-running host-side service | Plan remote Gateway hosting separately from the mobile client |
| Security | Not a hostile multi-tenant boundary; sandbox off by default | Security architecture is a release gate |
| Dependencies | pnpm workspace with extensive build controls | No bulk dependency additions |
| Repository size | GitHub metadata reports an unusually large size value | Investigate storage and clone strategy before local build |
| Verification | Static review only | Run focused CI/build checks in a later validation phase |

## 8. Phase 1 completion checklist

- [x] Confirm SEDANCE repository and default branch.

- [x] Confirm OpenClaw foundation identity from README and package metadata.

- [x] Review root licence and third-party notices.

- [x] Review Gateway architecture and plugin/extension direction.

- [x] Review Android and iOS companion documentation.

- [x] Review workspace configuration, CI workflow, and security policy.

- [ ] Verify complete repository tree, tracked lockfiles, Git LFS/object footprint, and exact upstream divergence.

- [ ] Run dependency/build/test validation on a suitable CI runner.

The unchecked items require deeper repository-tree and execution access; they are deliberately not marked complete.

## 9. Recommended next phase

**Phase 2 — Capability inventory and integration map.** Inventory what OpenClaw already provides (providers, channels, browser control, tools, skills, memory, MCP/plugin interfaces, mobile nodes, execution backends). Then compare each requested external project against those existing capabilities. Only add software where it provides a clear missing capability, and record its licence, maintenance status, deployment model, resource cost, security boundary, and integration method before adopting it.

No external software was added during Phase 1.
