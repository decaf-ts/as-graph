# 05 — Mastra Abstractions: decaf Wrappers and Equivalents

> Goal stated by the task: "fully decaf, but also wrap ALL Mastra functionality in decaf APIs and use it to recreate n8n." This section inventories the Mastra abstractions in `@mastra/core@1.83.0` (plus peer packages `@mastra/memory`, `@mastra/langfuse`, `@mastra/libsql`, `@mastra/pg`, `@mastra/observability`), maps each to the decaf surface that already exists, and flags what still needs a wrapper.

Status legend: **Wrapped** = a decaf module exposes the abstraction through decaf APIs today; **Partial** = wrapped for a subset or only via a host callback/extension point; **Missing** = no decaf wrapper yet.

## 1. Wrapper inventory (existing)

| Mastra abstraction | decaf wrapper / surface | Status | Notes |
|:--|:--|:--|:--|
| `Agent` | `MastraAgentStepHandler`, `core.agent` (`AgentNode`), `MastraAgentBuilder`, `MastraAgentZones` | Wrapped | Model, tools, hooks, skills, memory, processors, scorers, sub-agents, workspace zones |
| `Agent` sub-agents | `core.agent.subAgent` (`SubAgentNode`), `MastraAgentZones` | Wrapped | Leaf agents wired under a parent |
| `Tool` | `core.agent.tool` (`AgentToolNode`), `MastraToolBuilder`, `@tool` decorator (`MastraToolDecorator`) | Wrapped | Service methods become Mastra tools |
| Tool selector | `core.agent.toolSelector` | Wrapped | |
| Hooks | `core.agent.hook`, `core.agent.toolDeny`, `core.agent.delegationHook` | Wrapped | Before/after tool hooks; deny short-circuits |
| `Skill` / skill selector | `core.agent.skill`, `core.agent.skillSelector` | Wrapped | |
| `Sandbox` / `Workspace` | `core.agent.sandbox` (`AgentSandboxNode`); workspace zone resolved by host `resolveWorkspace` | **Partial** | See §2 — no first-class decaf Workspace model/service |
| `Scorer` / selector | `core.agent.scorer`, `core.agent.scorerSelector`, `MastraEvalModels` | Wrapped | |
| `Memory` | `core.agent.memory`, `core.agent.memorySelector`, `MastraMemory` | Wrapped | Storage matrix: in-memory/libsql/pg native; others host-bound |
| `Embedding` | `core.agent.embedding` | Wrapped | Model carried as agent config |
| `VectorStore` | `core.agent.vectorStore`, `MastraVectorStore`, `MastraAgeVectorDriver` | Wrapped | In-memory + pgvector/redis/upstash/qdrant/pinecone/supabase/mongodb/libsql/chroma + AGE |
| `Retriever` | `core.agent.retriever` | Wrapped | |
| Chunking | `core.agent.chunking` | Wrapped | |
| Rerank | `core.agent.rerank` | Wrapped | |
| RAG chains | `core.agent.chain.{qa,basic,summarization}`, `MastraRagStepHandlers` | Wrapped | Compile to Mastra workflow steps |
| Structured output parser | `core.agent.structuredOutputParser`, `MastraStructuredOutput` | Wrapped | |
| Information extractor | `core.agent.informationExtractor` | Wrapped | |
| LangChain code | `core.agent.langchainCode` | Wrapped | |
| Input processors | `core.agent.inputProcessor`, `MastraAgentProcessors` | Wrapped | Token cost / model selection variants |
| Output processors | `core.agent.outputProcessor`, `MastraAgentProcessors` | Wrapped | Batch parts, history compat, refusal/prefill/stream/file handlers |
| Guardrail | `core.agent.guardrail` | Wrapped | Tripwire → FAILED |
| HITL | `core.agent.hitl`, `MastraHitlStepHandler` | Wrapped | Native suspend/resume |
| `MCP server` | `core.agent.trigger.mcp`, `MastraMcpTrigger` | Wrapped (extension point) | Host-supplied MCP server surface |
| `Channels` | `core.agent.trigger.{slack,discord,telegram,teams}`, `core.agent.response.*`, `MastraChannelTrigger`, `MastraChannelResponse` | Wrapped (extension point) | Host-supplied channel adapters |
| `Voice` / TTS | `core.agent.voice`, `MastraVoiceStepHandler` | Wrapped (extension point) | Host-supplied voice factory |
| `Workflow` | `MastraWorkflowCompiler`, `MastraGraphExecutionBackend`, `MastraWorkflowManager` | Wrapped | Compile, execute, manage; `serializedStepGraph` |
| `Storage` | `MastraStorageWiring`, `MastraPersistence`, `MastraMetricsAdapter` | Wrapped | Layered routing with fail-closed durability |
| `Observability` | `MastraObservability`, `MastraMetricsGateway`, `MastraEventBridge` | Wrapped | Langfuse default + OUR-node exporter |
| `Memory` storage providers | `MastraMemory` provider matrix | Wrapped/Partial | Unbound providers fail closed |
| `Scorers`/evals | `MastraEvalModels`, scorer nodes | Wrapped | Read-only models |
| Schedules | `MastraScheduleTrigger` | Wrapped | Cron validated by Mastra |
| Predicates | `MastraConditionBridge`, condition evaluator | Partial | Graph conditions bridged; not a general predicate DSL |
| `LLM` / model router | `MastraAgentModelAdapter` | Wrapped | |
| `Stream` | `MastraEventBridge` | Wrapped | Mastra `fullStream` → facade events |
| Processor provider / tool provider | `MastraToolConfig`, `MastraAgentProcessors` | Partial | JSON-safe variants only |
| `Auth` | engine auth + `@decaf-ts/integrations/nest` Keycloak | Partial | Not Mastra auth |

## 2. The call-out abstractions that still need decaf wrappers

### 2.1 Workspace (explicitly named in the task) — needs a first-class wrapper
Today the agent exposes a `workspace` `@connection` port (`src/mastra/nodes/agent/node.ts:318`) typed `unknown`, and `MastraAgentZones` builds it only through a host callback `resolveWorkspace(wiring)` (`src/mastra/MastraAgentZones.ts:458`). The `core.agent.sandbox` node supplies sandbox config, but there is **no decaf `Workspace` model, service, or node** and no decaf API contract for what a workspace is.

**Recommendation:** add `@decaf-ts/as-graph`'s `GraphWorkspace` contract + a `MastraWorkspaceService` that wraps Mastra's `Workspace`/`LocalSandbox` with:
- a decaf model (`GraphWorkspaceModel`) persisted through the existing adapter/repository pattern;
- a `workspace` node kind (`core.agent.workspace`) so a workspace is authored on the canvas like any other node, rather than host-wired;
- zone resolution `resolveWorkspace` defaulting to this service;
- typed connection metadata replacing `workspace!: unknown`.

This makes "workspace" fully decaf and removes the last `unknown` zone on the agent node.

### 2.2 A2A (agent-to-agent protocol)
`@mastra/core/a2a` is not wrapped. If decaf agents should interoperate with external A2A agents, add `core.agent.a2a` + a reusable integrations A2A client. **Missing.**

### 2.3 Knowledge bases
`@mastra/core/knowledge` is not wrapped. RAG nodes cover vector retrieval, but a "knowledge base" (documents + chunking + embedding + store lifecycle) is a higher-level abstraction. Add a `GraphKnowledgeBase` model/service in integrations and a `core.agent.knowledge` node. **Missing.**

### 2.4 Datasets / evals datasets
`@mastra/core/datasets` and eval datasets are not wrapped; only read-only eval models exist (`MastraEvalModels`). If decaf wants first-class evaluation runs, add dataset models + a run service. **Partial/Missing.**

### 2.5 Background tasks, notifications, signals, classifier, relevance, browser, deployer, harness, loop, editor
These `@mastra/core` subpaths have no decaf wrapper:
- `background-tasks` — long-running task orchestration; **Missing** (decaf has its own `core/tasks` engine — prefer reusing it and exposing a Mastra adapter).
- `notifications` — **Missing**.
- `signals` — **Missing**.
- `classifier` / `relevance` — **Missing** (could be nodes over a model).
- `browser` — **Missing** (candidate for a reusable integrations browser service + `core.io.browser` node).
- `deployer` — **Missing**; decaf deployment is out of the engine's scope.
- `harness`, `loop`, `editor`, `agent-builder/ee` — **Missing/Partial** (`MastraAgentBuilder`/`MastraToolBuilder` cover the builder part).
- `cache` — only the persistence cache ledger exists (`MastraPersistence`); no general decaf cache abstraction over Mastra cache.

### 2.6 Memory semantics beyond provider selection
`MastraMemory` wraps provider selection well, but decaf has no first-class **thread / working-memory / semantic-recall** document model. A reviewer cannot author "this agent remembers thread X with working memory Y" as a decaf document; it is config passed through. **Recommendation:** expose a `GraphMemoryConfig` model and a `core.agent.memoryThread` (or memory selector) surface so memory semantics are first-class and persisted with the workflow.

## 3. Wrapping rules (to stay "fully decaf")

1. **Prefer existing decaf mechanisms.** Every wrapper should reuse `Model`, `Repository`, `ModelService`, `Adapter`, `Context`, `Service`, and `@decaf-ts/integrations` rather than inventing a parallel stack.
2. **Reusable services live in integrations.** Provider-specific logic (vector stores, memory storage, channels, voice, browser, A2A, knowledge) belongs in `@decaf-ts/integrations`, booted with explicit config; the node is a thin canonical adapter.
3. **Never leak Mastra instances into the document.** Manifests/node config carry JSON-safe config; live Mastra objects are built at execution time by the wrapper (the processors layer already enforces this — `src/mastra/nodes/processors/types.ts:20`).
4. **Fail closed on unbound extension points.** Channels, MCP, voice, memory/vector providers already fail closed rather than fabricate. Keep this for every new wrapper.
5. **Expose capabilities honestly.** Every new abstraction should add a row to `MASTRA_FEATURE_CAPABILITIES` so the editor/host can surface `SUPPORTED` / `PARTIAL` / `EXTENSION-POINT` / `NOT-SUPPORTED`.
6. **Test with the same driver suite.** A wrapper is not done until it has a unit test, a driver-run integration test, and (where it has an editor surface) a UI recipe.

## 4. Recommended wrapper backlog (ordered)

| Priority | Abstraction | Deliverable |
|:--|:--|:--|
| P0 | Workspace | `GraphWorkspaceModel` + `MastraWorkspaceService` + `core.agent.workspace` node; replace `workspace!: unknown` |
| P0 | Memory semantics | `GraphMemoryConfig` model + first-class thread/working-memory config |
| P1 | Knowledge bases | integrations knowledge service + `core.agent.knowledge` node |
| P1 | A2A | integrations A2A client + `core.agent.a2a` node |
| P1 | Browser | integrations browser service + `core.io.browser` node |
| P2 | Datasets / eval runs | dataset models + eval-run service |
| P2 | Cache | general decaf cache service over Mastra cache |
| P2 | Background tasks | adapter between decaf `core/tasks` and Mastra background tasks |
| P3 | Notifications / signals / classifier / relevance | nodes/services only if a concrete workflow needs them |

## 5. Amendment decisions (2026-12-05, authoritative)

The user approved the proposals above and added binding constraints. They are recorded here as decisions.

### 5.1 New wrappers MUST live in `as-graph/mastra`

- Every new wrapper, service, node adapter and capability row belongs under **`as-graph/src/mastra/**`** (the `as-graph/mastra` subpath). Do not add a wrapper to `for-angular`, a new package, or the integrations package unless it is a reusable provider service (see §5.2).
- The existing `MastraWorkflowCompiler`, `MastraGraphExecutionBackend`, `MastraNodeStepAdapter`, `MastraMemory`, `MastraPersistence`, `MastraCapabilities` and the `core.agent.*` family remain the home; new abstraction wrappers extend that module.
- A wrapper is a **decaf facade over the original Mastra API**, not a re-implementation. It exposes Mastra’s behaviour through decaf models/services/context/repositories/validation/errors and adds decaf security layers (credential resolution, tenancy/RLS, fail-closed capability checks, JSON-safe document boundary, observability).

### 5.2 Declarative-first

- **What can be declarative is declarative.** Every wrapper option must be expressible through `GraphWorkflowDocumentBuilder`/`GraphFlowBuilder` and the node decoration API; a UI-only option is not allowed (handbook §3.8 and `09-ui-expert-review.md` §5).
- Reusable provider logic lives in `@decaf-ts/integrations`; the Mastra wrapper is the thin adapter. Live Mastra objects are built at execution time and never leak into the document.

### 5.3 Full original Mastra API coverage

The target is to wrap the **full `@mastra/core` public surface** (plus peer packages), not only the current node family. The coverage table must have one row per abstraction and one of `WRAPPED` / `PARTIAL` / `EXTENSION-POINT` / `NOT-SUPPORTED` with a reason. The missing rows to add (from §2.2–§2.6) are:

- Workspace/sandbox (P0), memory semantics (P0), knowledge (P1), A2A (P1), browser (P1), datasets/eval runs (P2), cache (P2), background tasks (P2), signals/notifications/classifier/relevance (P3), deployer/harness/editor/agent-builder (P3).
- Add a `MastraApiSurface` coverage test that enumerates the public exports of the pinned `@mastra/core` version and fails when an export has neither a wrapper nor an explicit `NOT-SUPPORTED` decision.

#### 5.3.1 P2-09 full API-surface classification (implemented)

`as-graph/src/mastra/MastraCapabilities.ts` now exports the complete machine-readable classification as `MASTRA_API_SURFACE_COVERAGE` (one row per abstraction, 63 rows) plus `mastraApiSurfaceAreaOf()` and `mastraApiSurfaceExportPaths()`. The table is pinned to `@mastra/core@1.83.0` and classifies **all 87 export subpaths** in its `exports` map. `as-graph/tests/unit/graph/mastra/MastraApiSurface.test.ts` enumerates the pinned package's `exports` map at test time and fails on any unclassified, duplicate, or stale subpath; every area's optional `capability` link must agree with the matching `MASTRA_FEATURE_CAPABILITIES` verdict (`WRAPPED` maps to `SUPPORTED`).

The capability manifest was refreshed with the P2-01..P2-07 abstractions: `mastraRuntime`, `agentAuthoring`, `agentHooks`, `agentSkills`, `workspace`, `memorySemantics`, `a2a` (PARTIAL), `browser`, `datasets` (PARTIAL), `evalRuns` (PARTIAL), `schemaConversion`, `typeSurface`, `errorMapping` (PARTIAL), `authIntegration` (PARTIAL), `storageDomains` (PARTIAL), `predicateDsl` (PARTIAL), `processorProvider` (PARTIAL), `toolProvider` (PARTIAL), `telemetry` (PARTIAL), `deployer` (NOT-SUPPORTED), `harness` (NOT-SUPPORTED) and `editor` (NOT-SUPPORTED).

| Area | Verdict | Capability | `@mastra/core` subpaths | Reason |
|:--|:--|:--|:--|:--|
| `a2a` | PARTIAL | `a2a` | `./a2a`<br>`./a2a/client`<br>`./a2a/v1` | The A2A client protocol is wrapped by the reusable @decaf-ts/integrations a2a client/service and the core.agent.a2a node. External A2A servers, the A2A server surface and protocol-version negotiation stay host-owned. |
| `agent` | WRAPPED | `agentAuthoring` | `./agent` | Agent authoring (model, tools, hooks, skills, memory, processors, scorers, sub-agents and workspace zones) is wrapped by the core.agent.* node family, MastraAgentBuilder and MastraAgentZones. |
| `agent-builder` | EXTENSION-POINT | `builders` | `./agent-builder/ee` | The builder surface is reachable only through MastraAgentBuilder/MastraToolBuilder, which emit validated canonical documents; the EE agent-builder runtime is not vendored. |
| `agent-controller` | NOT-SUPPORTED | — | `./agent-controller` | The server-side AgentController is not wrapped. decaf drives agents through core.agent nodes and the engine backend, not a controller object. |
| `agent-durable` | EXTENSION-POINT | `suspendResume` | `./agent/durable` | Durable-agent execution is reachable only through the backend's optional native suspend/resume extension; the Mastra DurableAgent runtime class is not exposed as a document surface. |
| `agent-message-list` | PARTIAL | — | `./agent/message-list` | Message-list types and config are consumed by the wrapped agent runtime through MastraAgentStepHandler; no first-class decaf message-list model is authored. |
| `auth` | PARTIAL | `authIntegration` | `./auth`<br>`./auth/ee` | Authentication is served by the engine auth layer and @decaf-ts/integrations/nest Keycloak; Mastra's own auth/auth-ee surface is not wrapped. |
| `background-tasks` | WRAPPED | `backgroundTasks` | `./background-tasks` | MastraBackgroundTasksAdapter projects Mastra background tasks onto the Decaf core/tasks engine (TaskModel documents) in both directions and fails closed when either side is unbound. |
| `base` | NOT-SUPPORTED | — | `./base` | Mastra's base classes are an internal inheritance surface; decaf wrappers extend the decaf service/model/error hierarchies instead. |
| `browser` | WRAPPED | `browser` | `./browser` | The reusable @decaf-ts/integrations BrowserService plus the core.io.browser node wrap launch, navigate, snapshot, screenshot, click, fill, press, select, wait, evaluate, tabs and cookies; an unbound provider fails closed. |
| `bundler` | NOT-SUPPORTED | — | `./bundler` | Mastra's bundler is a build-time deployment concern outside the graph engine's scope; decaf uses its own build pipeline. |
| `cache` | WRAPPED | `cache` | `./cache` | MastraCacheAdapter binds Mastra's server cache to the reusable @decaf-ts/integrations cache contract, keeping live caches out of documents and failing closed when unbound. |
| `channels` | EXTENSION-POINT | `channelTriggers` | `./channels` | Slack/Discord/Telegram/Teams trigger and response nodes run over host-supplied Mastra channel adapters; the adapter catalogue is metadata-only and an unbound host surface fails closed. |
| `classifier` | EXTENSION-POINT | `classifier` | `./classifier` | Mastra's decision Classifier is reached only through the existing processor/guardrail pipeline, where model-carrying processor nodes resolve their decision model through the host model resolver; no standalone classifier node exists. |
| `coding-agent` | NOT-SUPPORTED | — | `./coding-agent` | The coding-agent runtime is a host application surface; no concrete graph workflow needs it and no decaf wrapper is fabricated. |
| `datasets` | PARTIAL | `datasets` | `./datasets` | MastraDatasetModels project read-only dataset, dataset-item and dataset-version rows over Mastra storage; Mastra owns the data and write paths are not exposed. |
| `deployer` | NOT-SUPPORTED | `deployer` | `./deployer` | decaf deployment is outside the engine's scope; there is no Mastra Deployer wrapper or node. |
| `di` | NOT-SUPPORTED | — | `./di` | Mastra's DI container is not wrapped; decaf uses @decaf-ts/injectable-decorators for dependency injection. |
| `editor` | NOT-SUPPORTED | `editor` | `./editor` | The Mastra editor surface is a UI package; as-graph is backend-only and the graph editor lives in for-angular. |
| `error` | PARTIAL | `errorMapping` | `./error` | Mastra error classes are mapped onto the decaf GraphError hierarchy at the wrapper boundary; not every Mastra error subtype is surfaced individually. |
| `evals` | PARTIAL | `evalRuns` | `./evals`<br>`./evals/scoreTraces` | MastraEvalModels and MastraEvalRunService expose read-only eval/experiment and score-trace rows over host-bound Mastra storage; dataset mutation and experiment authoring stay host-owned. |
| `events` | WRAPPED | `runEventStream` | `./events` | MastraEventBridge maps Mastra fullStream events onto the shared run event envelopes and run bus, replayed over SSE. |
| `features` | NOT-SUPPORTED | — | `./features` | Mastra's feature-flag surface is not wrapped; decaf uses the reusable @decaf-ts/integrations feature-flags service. |
| `harness` | NOT-SUPPORTED | `harness` | `./harness` | Mastra harness is a host-level agent test/scaffolding surface; no concrete workflow needs it and decaf uses its own test harness. |
| `hooks` | WRAPPED | `agentHooks` | `./hooks` | Before/after tool hooks and delegation hooks are wrapped by core.agent.hook, core.agent.toolDeny and core.agent.delegationHook. |
| `integration` | NOT-SUPPORTED | — | `./integration` | Mastra's integration-package surface is not an engine abstraction; provider integrations are wrapped individually where a concrete wrapper exists. |
| `knowledge` | WRAPPED | `knowledgeBases` | `./knowledge` | The reusable @decaf-ts/integrations knowledge service and the core.agent.knowledge node wrap the document → chunk → embed → store → search lifecycle with a JSON-safe descriptor only. |
| `license` | NOT-SUPPORTED | — | `./license` | Mastra license gating is a vendor concern; decaf does not wrap or enforce it. |
| `llm` | WRAPPED | `agentLlmNode` | `./llm` | MastraAgentModelAdapter wraps model selection and routing for the agent LLM node. |
| `logger` | NOT-SUPPORTED | — | `./logger` | Mastra's logger is not wrapped; decaf uses @decaf-ts/logging for engine and wrapper logging. |
| `loop` | WRAPPED | `whileUntil` | `./loop`<br>`./loop/server` | while/until/dowhile/dountil loops and core.flow.break compile to native Mastra loop steps with a break sentinel. |
| `mastra` | WRAPPED | `mastraRuntime` | `.`<br>`./mastra` | The Mastra runtime root is wrapped by MastraGraphExecutionBackend and MastraWorkflowManager and loaded only through the runtime engine loader. |
| `mcp` | EXTENSION-POINT | `mcpServerTrigger` | `./mcp` | The MCP server trigger runs over a host-supplied @mastra/mcp server surface and fails closed without it. |
| `memory` | WRAPPED | `memoryStorage` | `./memory` | MastraMemory resolves a first-class GraphMemoryConfig into a live Mastra Memory with the native libsql/pg/in-memory storage matrix; other providers are host-bound and fail closed. |
| `notifications` | NOT-SUPPORTED | `notifications` | `./notifications` | Mastra's notification inbox is a server-level thread inbox bound to Mastra storage domains and live agent threads. decaf already has execution events, the run bus, channels and HITL, and no concrete workflow needs it. |
| `observability` | WRAPPED | `engineObservability` | `./observability`<br>`./observability/context-storage` | MastraObservability catches every engine signal, defaults to langfuse, and the OUR-node exporter scopes decaf-owned signals separately from engine-internal signals. |
| `package` | NOT-SUPPORTED | — | `./package.json` | The package metadata export is not a runtime API surface; it is classified only so the pinned export map is fully covered. |
| `predicate` | PARTIAL | `predicateDsl` | `./predicate` | Graph conditions are bridged through MastraConditionBridge and evaluateConditionSync; Mastra's general predicate DSL is not exposed. |
| `processor-provider` | PARTIAL | `processorProvider` | `./processor-provider` | JSON-safe processor variants are wrapped by core.agent.inputProcessor/outputProcessor; arbitrary Mastra processor providers are host-owned. |
| `processors` | WRAPPED | `inputProcessors` | `./processors` | MastraAgentProcessors wraps Mastra's input/output processor and guardrail pipelines as per-run agent overrides, including tripwire → FAILED mapping. |
| `relevance` | EXTENSION-POINT | `relevance` | `./relevance` | Relevance ordering is served by the RAG rerank node's host reranker port and the agent scorer node's resolveScorer; the relevance providers themselves are not wrapped and no concrete workflow needs them. |
| `request-context` | NOT-SUPPORTED | — | `./request-context` | Mastra's request context is not wrapped; decaf's Context and workspace scope carry request, tenant and auth state through the engine. |
| `schedules` | WRAPPED | `scheduleTrigger` | `./schedules` | Schedule trigger nodes declare Mastra's native scheduled-workflow schedule, validated with Mastra's own validateCron, and the scheduler starts runs on each fire. |
| `schema` | WRAPPED | `schemaConversion` | `./schema` | MastraSchemaConverter and MastraModelSchemaConverter translate decaf model schemas to Mastra's schema surface. |
| `server` | NOT-SUPPORTED | — | `./server` | Mastra's server surface is not wrapped; as-graph is served through its own NestJS integration and controllers. |
| `signals` | NOT-SUPPORTED | `signals` | `./signals` | Mastra agent signals are live-Agent, thread-state runtime constructs, not JSON-safe document surfaces. The engine emits its own execution signals over the event emitter and run bus, and no concrete workflow needs Mastra agent signals. |
| `skills` | WRAPPED | `agentSkills` | `./skills` | Skills and skill selection are wrapped by core.agent.skill and core.agent.skillSelector. |
| `storage` | WRAPPED | `layeredPersistence` | `./storage`<br>`./storage/constants` | Gate-A-approved per-layer routing wraps workflows, replays, cache, pins and workspace persistence through the decaf adapter/repository layer, with host adapters overriding through MASTRA__PERSISTENCE__*. |
| `storage-domains` | PARTIAL | `storageDomains` | `./storage/dashboards`<br>`./storage/domains/agents`<br>`./storage/domains/mcp-clients`<br>`./storage/domains/mcp-servers`<br>`./storage/domains/prompt-blocks`<br>`./storage/domains/scorer-definitions`<br>`./storage/domains/skills`<br>`./storage/domains/favorites`<br>`./storage/domains/workspaces` | The decaf adapter/repository layer wraps the workflow, replay, cache, pin and workspace domains it needs. Mastra's auxiliary storage domains (favorites, prompt blocks, dashboards, mcp clients/servers, scorer definitions, skills) are reached only through host-bound Mastra storage where required, not projected as decaf models. |
| `stream` | WRAPPED | `runEventStream` | `./stream` | MastraEventBridge maps the Mastra stream onto the shared run event envelopes and run bus, replayed over SSE. |
| `telemetry` | PARTIAL | `telemetry` | `./telemetry` | Engine observability feeds Mastra telemetry spans and the OUR-node exporter; Mastra's standalone telemetry entrypoint is not exposed directly. |
| `test-utils` | NOT-SUPPORTED | — | `./test-utils/llm-mock` | Mastra's LLM mock is a test utility; decaf tests use their own fixtures and this surface is not part of the engine. |
| `tool-loop-agent` | NOT-SUPPORTED | — | `./tool-loop-agent` | Tool-loop-agent runtime is not wrapped; decaf expresses agent/tool loops through the core.agent.tool and flow nodes. |
| `tool-provider` | PARTIAL | `toolProvider` | `./tool-provider` | JSON-safe tool configuration is wrapped by MastraToolConfig and MastraToolBuilder; arbitrary Mastra tool providers are host-owned. |
| `tools` | WRAPPED | `agentToolBuilders` | `./tools`<br>`./tools/is-vercel-tool` | The tool abstraction is wrapped by core.agent.tool, MastraToolBuilder and the @tool decorator; the Vercel-tool detector is an internal helper of that surface. |
| `tts` | EXTENSION-POINT | `voice` | `./tts` | TTS is reachable only through the host-supplied voice surface used by core.agent.voice; @mastra/voice-* providers are not vendored and the node fails closed without the host factory. |
| `types` | WRAPPED | `typeSurface` | `./types` | The @mastra/core type declarations are consumed by the decaf wrappers; they are type-only and never leak live instances into a document. |
| `utils` | NOT-SUPPORTED | — | `./utils`<br>`./utils/zod-to-json`<br>`./utils/collect-tool-mocks`<br>`./utils/safe-stringify` | Mastra's internal helper exports are not a public abstraction; decaf uses its own shared utilities and never depends on them directly. |
| `vector` | WRAPPED | `vectorStores` | `./vector`<br>`./vector/filter` | MastraVectorStore wraps the native in-memory/pgvector/redis/upstash/qdrant/pinecone/supabase/mongodb/libsql/chroma stores and the custom AGE/Graph stores over a host driver, failing closed when unbound. |
| `voice` | EXTENSION-POINT | `voice` | `./voice` | Voice resolves Mastra's VoiceConfig through a host-supplied voice surface; @mastra/voice-* providers are not vendored and the node fails closed without the host factory. |
| `workflows` | WRAPPED | `workflowRun` | `./workflows`<br>`./workflows/builder`<br>`./workflows/evented`<br>`./workflows/_constants` | MastraWorkflowCompiler compiles canonical documents to native Mastra workflows, and MastraWorkflowManager wraps run/create/update/delete/list/lookup/serialize over the live runtime. Dynamic workflow persistence is the one excluded feature (workflowPersist). |
| `worker` | NOT-SUPPORTED | — | `./worker` | Mastra's worker surface is not wrapped; decaf uses the core/workers task execution engine. |
| `workspace` | WRAPPED | `workspace` | `./workspace` | A first-class GraphWorkspace model/service/repository/scope plus MastraWorkspaceService and the core.agent.workspace node wrap local filesystem/sandbox workspaces; other providers are host extension points that fail closed. |

### 5.4 Implementation order (approved)

1. Workspace model/service/node; remove `workspace!: unknown`.
2. Memory semantics (`GraphMemoryConfig` + first-class thread/working-memory config).
3. Knowledge, A2A, browser.
4. Datasets/eval runs, cache, background tasks.
5. Signals/notifications/classifier/relevance, deployer/harness/editor.
6. `MastraApiSurface` coverage test + capability table refresh.

Each step requires: unit test, driver integration test, declarative builder path, and (if it has an editor surface) a Storybook/UI story. A wrapper is not “done” until all five exist.
