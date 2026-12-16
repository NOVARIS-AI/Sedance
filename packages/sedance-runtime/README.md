# @sedance/runtime

SEDANCE-owned runtime contracts inspired by the comparative review of Hermes Agent, NanoClaw and ZeroClaw. The package deliberately does not embed a second agent loop or Gateway.

## Included

- Task lifecycle service with idempotent creation, optimistic concurrency, approval gates, pause/resume, cancellation and terminal results.
- Worker leases with bounded renewal, expiry recovery and opaque fencing tokens. Renewal, completion and failure are accepted only from the current worker with a live token; an expired worker cannot finish a run after another worker reclaims it.
- Governed skill lifecycle: proposal, review, test evidence, approval, activation, rejection and revocation.
- Execution-driver contract and validation for bounded resource limits, explicit mount targets, opaque credential references, non-secret environment variables and explicit network policy.

## Integration boundary

The `TaskStore` and `SkillStore` interfaces require an atomic, durable implementation. The in-memory stores in tests are test fixtures only. Production wiring must use SEDANCE's existing persistence layer and implement compare-and-set transitions plus event append in one transaction. For task transitions, the durable adapter must also enforce the optional lease-token and expiry fencing condition in that same transaction; checking a lease only in application code is not sufficient.

The `ExecutionDriver` is a contract, not a container launcher. Production wiring must adapt the existing OpenClaw sandbox backends and preserve their admission, mount-validation, lifecycle and cleanup checks. Do not implement a second Docker/Podman control plane.

No API route, Gateway method, UI, database migration, production driver or autonomous skill activation is enabled by this package yet. That wiring is intentionally a separate integration step after contract tests pass. The validator is defence-in-depth, not a substitute for the existing sandbox boundary or a complete security policy.
