# SEDANCE — External Source Adoption Map

**Target:** `NOVARIS-AI/Sedance`  
**Working branch:** `sedance/phase-5-runtime-foundation`  
**Purpose:** Track which capabilities already exist in SEDANCE, which specialist repositories are candidates, and what should be imported versus adapted or kept separate.

## Decision

SEDANCE keeps its existing OpenClaw Gateway and companion architecture as the host. Specialist repositories are capability references or optional adapters, not a reason to add multiple competing agent loops. Copy source only when a concrete gap is demonstrated, the exact upstream files and dependency tree have been reviewed, the licence permits the intended use, and a regression test can prove the integration.

## Existing SEDANCE capabilities found in source

| Capability | Existing implementation | Current boundary / gap |
| --- | --- | --- |
| Android companion | `apps/android`, Gateway pairing, node runtime, device handlers | Companion is present; it is not automatically a universal phone-control agent. |
| Android UI control | `apps/android/app/src/thirdParty/java/ai/openclaw/app/accessibility/`, `MobileUiHandler.kt`, `OpenClawAccessibilityService.kt`, `AccessibilityActionExecutor.kt`, `AccessibilitySnapshotter.kt` | Full accessibility-backed observe/act implementation exists in the `thirdParty` flavor. The `play` flavor deliberately supplies an unavailable stub. OpenPhoneUse's MIT-licensed Set-of-Mark geometry/drawing component is now adapted into consented Live View frames, labelling actionable nodes as `n0`, `n1`, etc. Preserve explicit user enablement and distribution-policy review. |
| Mobile protocol | Generated `OpenClawMobileUiCommand` protocol; `InvokeDispatcher` gates the capability on the feature flag and live service connection | Already provides the bridge from Gateway invokes to the Android companion. Test the actual third-party APK on target devices. |
| Voice | Android Talk, push-to-talk, voice wake, speech capture/playback and realtime coordination under `apps/android/app/src/main/java/ai/openclaw/app/voice` | Existing voice stack; compare specialist pipelines only against measured latency, reliability and provider coverage. |
| Browser | Existing browser tool, browser-control documentation, profiles, isolation and MCP contract | Benchmark against specialist browser agents before replacing or adding a second browser runtime. |
| Memory | Memory Core, active-memory extension, memory search and provider extension points | Evaluate retrieval quality and user controls before adding another memory store. |
| Durable tasks | `packages/sedance-runtime`: task lifecycle, leases/fencing, approval states, cancellation, execution coordinator and persistent state-store integration | SEDANCE-owned runtime exists; Gateway/API and user-facing task controls remain separate integration work where not already wired. |
| Skill governance | `packages/sedance-runtime/src/skill-governance.ts` and tests | Governed proposal/review/test/approval lifecycle exists; do not allow autonomous permission escalation. |
| Execution boundary | SEDANCE execution-driver contract and OpenClaw exec adapter | Adapter uses the existing admitted exec/sandbox/approval path; it is not a new container launcher. |
| Desktop companions | Native desktop application code exists in the OpenClaw tree | A dedicated cross-platform computer-use audit and benchmark is still required before claiming Skydive-equivalent desktop control. |
| MCP and plugins | Existing plugin/MCP ecosystem | Prefer existing integrations and capability discovery over duplicating connectors. |

## Specialist repositories by capability

The entries below are candidates from the research shortlist, not claims that their source has already been imported. Before copying any code, record the exact upstream commit, licence file, transitive dependencies, security boundary and files selected.

### Android phone control

| Repository | Intended review |
| --- | --- |
| [Mika](https://github.com/wangzan101/mika) | Compare companion lifecycle, task loop, pairing, scheduling and device interaction with SEDANCE's existing Android node. README licence was identified as Apache-2.0 in the initial review; re-check the exact commit and notices before reuse. |
| [OpenPhoneUse](https://github.com/joungminsung/OpenPhoneUse) | Compare accessibility-tree actions, confirmation flow and no-PC operation. README licence was identified as MIT in the initial review; re-check before reuse. |
| [DroidClaw](https://github.com/unitedbyai/droidclaw) | Compare task planning, recovery and UI-action verification. |
| [OpenDroid](https://github.com/JMAN730/opendroid) | Compare multi-step planning and accessibility automation. |
| [MobileUse](https://github.com/MadeAgents/mobile-use) | Use as an evaluation and mobile-agent architecture reference. |
| [Mobile-Agent](https://github.com/X-PLUG/MobileAgent) | Compare visual mobile interaction and grounding. |
| [AppAgent](https://github.com/TencentQQGYLab/AppAgent) | Compare app exploration and UI operation methods. |
| [Open-AutoGLM](https://github.com/zai-org/Open-AutoGLM) | Compare mobile-agent model/action protocol. |
| [MagicPhone](https://github.com/fazakis/magicphone) | Review Android accessibility and task-runner patterns. |
| [Omni](https://github.com/stevancarlon/omni) | Review accessibility control and self-hosted service boundaries. |
| [agent-phone](https://github.com/lurenss/agent-phone) | Compare structured accessibility snapshots and action contracts. |

**Adoption decision:** Do not import a second Android accessibility service until a benchmark demonstrates a concrete advantage over SEDANCE's existing third-party implementation. Prefer importing isolated improvements (freshness checks, recovery, node grounding, test cases) into the existing service.

### Desktop and computer use

| Repository | Intended review |
| --- | --- |
| [DeskDive](https://github.com/lymvista/DeskDive) | Compare Skydive-style desktop control and screen interaction. |
| [AutoCua](https://github.com/ComputerUseAgent/AutoCua) | Compare cross-device computer-use orchestration. |
| [Agent S](https://github.com/simular-ai/Agent-S) | Compare GUI planning and action verification. |
| [CUA](https://github.com/trycua/cua) | Review computer-use SDK, environments and evaluation. |
| [OpenAdapt](https://github.com/OpenAdaptAI/OpenAdapt) | Review workflow learning from demonstrations. |
| [Bytebot](https://github.com/bytebot-ai/bytebot) | Review self-hosted desktop execution. |
| [Open Interpreter](https://github.com/OpenInterpreter/open-interpreter) | Compare local computer-task execution boundaries. |
| [Self-Operating Computer](https://github.com/OthersideAI/self-operating-computer) | Compare screen-grounded action loops. |

**Adoption decision:** Desktop control remains a separate audited lane. Do not claim full computer control based only on browser automation or existing desktop companion connectivity.

### Browser automation

| Repository | Intended review |
| --- | --- |
| [Browser Use](https://github.com/browser-use/browser-use) | Compare persistent browser-agent sessions and task success. |
| [Stagehand](https://github.com/browserbase/stagehand) | Compare structured browser actions and extraction. |
| [Skyvern](https://github.com/Skyvern-AI/skyvern) | Compare visual browser workflows; review AGPL obligations before any code reuse. |
| [Playwright MCP](https://github.com/microsoft/playwright-mcp) | Compare MCP browser-control contract. |
| [agent-browser](https://github.com/vercel-labs/agent-browser) | Compare CLI-driven browser actions. |
| [Midscene.js](https://github.com/web-infra-dev/midscene) | Compare visual grounding for web UIs. |
| [Nanobrowser](https://github.com/nanobrowser/nanobrowser) | Compare multi-agent browser workflows. |
| [BrowserOS](https://github.com/browseros-ai/BrowserOS) | Compare integrated browser-agent design. |
| [Puppeteer](https://github.com/puppeteer/puppeteer) | Reuse only as a browser automation dependency if the existing browser adapter needs it. |
| [Selenium](https://github.com/SeleniumHQ/selenium) | Reuse only for a demonstrated cross-browser testing gap. |

### Agent runtime and orchestration

| Repository | Intended review |
| --- | --- |
| [Hermes Agent](https://github.com/NousResearch/hermes-agent) | Skill learning, session recall and subagent governance patterns. |
| [NanoClaw](https://github.com/qwibitai/nanoclaw) | Execution-driver, worker isolation and credential-broker patterns. |
| [ZeroClaw](https://github.com/zeroclaw-labs/zeroclaw) | Durable run lifecycle, approval and audit patterns. |
| [nanobot](https://github.com/HKUDS/nanobot) | Lightweight agent runtime patterns. |
| [PicoClaw](https://github.com/sipeed/picoclaw) | Resource-efficient runtime patterns. |
| [Agent Zero](https://github.com/agent0ai/agent-zero) | Tool and agent-environment patterns. |
| [IronClaw](https://github.com/nearai/ironclaw) | Security-conscious tool execution patterns. |
| [Moltis](https://github.com/moltis-org/moltis) | Personal-agent runtime patterns. |

**Adoption decision:** Hermes, NanoClaw and ZeroClaw have already informed SEDANCE's task, skill-governance and execution-driver design. Do not add their complete runtimes as parallel defaults.

### Memory and knowledge

| Repository | Intended review |
| --- | --- |
| [Mem0](https://github.com/mem0ai/mem0) | Memory extraction and scoped recall evaluation. |
| [Letta](https://github.com/letta-ai/letta) | Inspectable persistent agent-state model. |
| [Graphiti](https://github.com/getzep/graphiti) | Temporal knowledge-graph retrieval. |
| [Khoj](https://github.com/khoj-ai/khoj) | Personal knowledge search. |
| [RAGFlow](https://github.com/infiniflow/ragflow) | Document extraction and retrieval. |
| [LlamaIndex](https://github.com/run-llama/llama_index) | Data connectors and retrieval components. |

**Adoption decision:** Benchmark against existing Memory Core/LanceDB paths first. Avoid two competing default memory stores.

### Voice and speech

| Repository | Intended review |
| --- | --- |
| [Pipecat](https://github.com/pipecat-ai/pipecat) | Realtime voice pipeline and provider interoperability. |
| [LiveKit Agents](https://github.com/livekit/agents) | Realtime audio transport and agent orchestration. |
| [Vocode](https://github.com/vocodedev/vocode-python) | Voice-agent architecture. |
| [whisper.cpp](https://github.com/ggml-org/whisper.cpp) | On-device speech recognition option. |
| [Piper](https://github.com/OHF-Voice/piper1-gpl) | Local speech synthesis; review GPL obligations. |
| [Kokoro](https://github.com/hexgrad/kokoro) | Speech-synthesis model option. |

### Workflow and integrations

| Repository | Intended review |
| --- | --- |
| [LangGraph](https://github.com/langchain-ai/langgraph) | Stateful workflow and human-in-the-loop patterns. |
| [Temporal](https://github.com/temporalio/temporal) | Durable execution semantics. |
| [n8n](https://github.com/n8n-io/n8n) | Optional visual workflow product; do not assume its fair-code licence permits embedding. |
| [Kestra](https://github.com/kestra-io/kestra) | Event-driven workflow patterns. |
| [Prefect](https://github.com/PrefectHQ/prefect) | Workflow orchestration patterns. |
| [Activepieces](https://github.com/activepieces/activepieces) | Connector and automation patterns. |
| [Model Context Protocol](https://github.com/modelcontextprotocol) | Standard tool/resource protocol. |
| [Composio](https://github.com/ComposioHQ/composio) | Optional external-app connector layer. |
| [Pipedream](https://github.com/PipedreamHQ/pipedream) | Optional integration patterns; review product/licence terms. |

### Visual understanding and OCR

| Repository | Intended review |
| --- | --- |
| [OmniParser](https://github.com/microsoft/OmniParser) | Screen element detection and grounding. |
| [UI-TARS](https://github.com/bytedance/UI-TARS) | GUI-agent visual reasoning. |
| [PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR) | OCR engine and multilingual extraction. |
| [Tesseract](https://github.com/tesseract-ocr/tesseract) | OCR fallback. |
| [OpenCV](https://github.com/opencv/opencv) | Image-processing primitives. |

## Required source-import checklist

For each candidate selected for actual code reuse:

1. Pin the upstream repository URL and full commit SHA.

2. Fetch and retain the exact licence and required notices for the pinned commit.

3. Inventory copied files and transitive dependencies; check whether generated code or model weights have separate terms.

4. Prefer a narrow adapter or isolated package over copying an entire competing runtime.

5. Keep secrets out of worker environments; use opaque credential references and existing SEDANCE admission/approval paths.

6. Add tests for normal behavior, denied permissions, stale UI snapshots, cancellation, reconnection, timeouts and failure recovery as applicable.

7. Run the affected build and tests; record the exact commands and results. A source commit is not proof that an APK or runtime works on a real device.

## Immediate phone-control path

The existing accessibility implementation is under the Android `thirdParty` source set, while the Play source set returns `MOBILE_UI_UNAVAILABLE`. The Android Gradle project defines `play` and `thirdParty` product flavors. For a phone-control test, build and test the third-party variant, then explicitly enable the SEDANCE accessibility service in Android Settings. Keep the service off until the user enables it. Do not claim compatibility with a particular phone until an on-device test has passed.

## Status

- Repository and branch structure inspected.

- Existing Android mobile-UI implementation located; it is not a missing feature in the third-party source set.

- External candidates mapped for source-level review.

- No external repository has been vendored by this document.

- No build or device test is claimed by this document.
