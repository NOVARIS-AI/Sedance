# SEDANCE Stage 8 — Desktop Computer-Use Vertical Slice

## Implemented path

The desktop goal tool is registered beside the existing `computer` tool when the current run has a supported computer provider and a vision-capable model.

```text
User goal
  -> computer_goal
  -> active run's bound LLM runtime (completeSimple)
  -> one-step JSON planner
  -> existing computer tool
  -> selected desktop provider
  -> fresh window observation + accessibility elements
  -> one action
  -> re-observe + verify
  -> adapt or finish
```

## Source modules

- `src/sedance/computer-use-loop/types.ts`: observation, action, planner, executor and run contracts.
- `llm-planner.ts`: validates one-step JSON plans and retries malformed output once.
- `runtime-llm.ts`: binds the planner to the active model's `LlmRuntime.completeSimple`.
- `cua-adapter.ts`: maps supported goal actions to the existing computer tool.
- `run-goal.ts`: observe → plan → approve → act → re-observe → verify → adapt.
- `run-computer-goal.ts`: safety gate, external cancellation and overlay cleanup.
- `safety.ts`: sensitive-action classifier and kill-switch primitives.
- `computer-goal-tool.ts`: registered `computer_goal` agent tool, window selection and fresh observation binding.
- `computer-goal-tool.test.ts`: window-selection and observation-reference tests.

## Safety and routing properties

- Uses the active agent model runtime; no separate model key or provider is introduced.
- Requires an exact window reference. Automatic selection happens only when exactly one controllable window exists.
- Multiple windows return `needs_window_selection`; the tool does not guess.
- Element actions carry the latest observation ID.
- A stale/refused action is not reported as success.
- Sensitive actions are denied unless a dedicated approval callback is wired.
- The tool is classified as a placement capability and denied by default inside the sandbox.
- Tool abort is propagated into the goal loop; overlay cleanup runs in a finally block.

## Current limitations

- The planner receives the structured accessibility elements, not the screenshot image block. Visual reasoning over screenshots is not yet connected to this planner.
- The current CUA goal adapter supports click, type, key, scroll and wait. Drag and navigation are not yet implemented in this adapter.
- The sensitive-action approval callback is intentionally not wired yet, so sensitive operations fail closed.
- The Android adapter module exists, but this desktop goal tool is not yet a unified cross-device executor.
- No real desktop host has been attached for end-to-end testing in this sprint.
- The existing provider still determines the supported OS actions and permissions; this tool does not create new OS privileges.

## Stage 8 exit criteria

- [x] Computer-goal loop modules ported onto the current sprint base without rolling back newer Gateway changes.
- [x] Registered `computer_goal` beside the existing computer tool.
- [x] Planner wired to the active model runtime.
- [x] Explicit multi-window selection and fresh observation IDs.
- [x] External cancellation propagation and safe default denial.
- [x] Unit tests authored for loop, runtime binding and tool-level window/observation behavior.
- [ ] Run focused tests and type checks in a real checkout.
- [ ] Validate on a real desktop host and record supported provider/OS behavior.
- [ ] Add screenshot-aware planning and a user-mediated approval callback before expanding sensitive actions.
