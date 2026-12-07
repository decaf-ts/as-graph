/**
 * @module as-graph/mastra/MastraCapabilities
 * @summary Exported Mastra capability table (SAA-196).
 * @description The Mastra wrapper declares, per feature, whether the backend
 * supports it natively, not at all, or only through an extension point. The
 * table is exported alongside the engine-agnostic
 * {@link GraphBackendCapabilities} projection (code-mode + workflow
 * listing/lookup) so hosts and servers can surface honest limitations without
 * probing the backend.
 */
import type {
  GraphBackendCapabilities,
  GraphBackendCapabilityStatus,
} from "../engine/execution/GraphExecutionBackend";

/**
 * Whether Mastra supports a feature natively, not at all, only partially, or
 * exclusively through a declared extension point.
 */
export type MastraFeatureVerdict =
  | "SUPPORTED"
  | "NOT-SUPPORTED"
  | "EXTENSION-POINT"
  | "PARTIAL";

/** A single row of the exported Mastra capability table (SAA-196). */
export interface MastraFeatureCapability {
  /** The engine feature being described. */
  feature: string;
  /** The declared Mastra verdict for the feature. */
  verdict: MastraFeatureVerdict;
  /** Human-readable detail for the verdict. */
  detail?: string;
}

/**
 * The exported Mastra capability table (SAA-196). Every row names a feature and
 * whether Mastra supports it natively, not at all, or through a declared
 * extension point. `pinning` is SUPPORTED through the shared decaf pinning
 * layer over the routed `pins` persistence adapter; `parallel` is SUPPORTED because the compiler derives
 * dependency layers from the planner's plan when supplied and from the shared
 * graph topology otherwise, then emits native `workflow.parallel(...)` groups
 * with port-identity fan-in. The wrapper fails loudly rather than silently
 * degrading behaviour.
 */
export const MASTRA_FEATURE_CAPABILITIES: readonly MastraFeatureCapability[] = [
  {
    feature: "builders",
    verdict: "EXTENSION-POINT",
    detail: "translate the emitted canonical document",
  },
  { feature: "declarativeDocument", verdict: "SUPPORTED" },
  { feature: "nodeExecutorByKind", verdict: "SUPPORTED" },
  {
    feature: "graphicalConditions",
    verdict: "SUPPORTED",
    detail: "branch predicates delegate to as-graph evaluateConditionSync",
  },
  {
    feature: "codeModeConditions",
    verdict: "SUPPORTED",
    detail:
      "code conditions, code/map nodes, value templates and expression bindings are evaluated host-side in the facade CodeSandboxEvaluator",
  },
  { feature: "whileUntil", verdict: "SUPPORTED" },
  { feature: "foreach", verdict: "SUPPORTED" },
  {
    feature: "stepPerNode",
    verdict: "SUPPORTED",
    detail:
      "every document node compiles to a Mastra step, including loops (an outer step over the native foreach/dowhile/dountil body) and core.flow.break (a break step whose sentinel ends the enclosing loop)",
  },
  {
    feature: "parallel",
    verdict: "SUPPORTED",
    detail:
      "the compiler uses the planner's layers when supplied (falling back to the shared validated topology) and emits native workflow.parallel groups with port-identity fan-in; loop bodies are compiled recursively",
  },
  { feature: "parametersStateBindings", verdict: "SUPPORTED" },
  { feature: "runsSnapshotsObservables", verdict: "SUPPORTED" },
  {
    feature: "runEventStream",
    verdict: "SUPPORTED",
    detail:
      "run event envelopes stream over the shared run bus (in-process by default, integration Redis streams when configured) and are replayed over SSE",
  },
  {
    feature: "engineObservability",
    verdict: "SUPPORTED",
    detail:
      "the mastra engine's observability entrypoint catches every signal; langfuse (@mastra/langfuse) is the default and always-present export target, wired from MASTRA__OBSERVABILITY__* with gate-C credentials failing closed",
  },
  {
    feature: "ourNodeObservabilityIsolation",
    verdict: "SUPPORTED",
    detail:
      "the compiler stamps a decafNode origin onto every translated step, including loop outer steps and break steps; the OUR-node exporter scopes OUR-node signals separately from engine-internal signals in OUR observability layer",
  },
  {
    feature: "layeredPersistence",
    verdict: "SUPPORTED",
    detail:
      "gate-A-approved per-layer routing: workflows via the as-graph adapter only, replays versioned-with-restore on fs, cache ledger on ram (atomically invalidated on fingerprint change), pins backing the shared decaf pinning service; host adapters override (MASTRA__PERSISTENCE__*)",
  },
  {
    feature: "edgeStateEvents",
    verdict: "EXTENSION-POINT",
    detail: "derived from the document's declared routing",
  },
  {
    feature: "suspendResume",
    verdict: "EXTENSION-POINT",
    detail:
      "Mastra native; exposed through the optional backend resume?() extension",
  },
  { feature: "humanApproval", verdict: "SUPPORTED" },
  {
    feature: "pinning",
    verdict: "SUPPORTED",
    detail:
      "the decaf GraphPinningService over the routed pins persistence adapter: pin/unpin through the engine, pinned outputs reused with the producing step skipped, fingerprint invalidation on node/input change, dependency pin sets and binary holders; pins survive restart on the fs layer",
  },
  {
    feature: "testStep",
    verdict: "SUPPORTED",
    detail:
      "single-node and subgraph Test steps run the regular engine execution on an isolated synthetic document with injected upstream data, budgets and events; the source document and pins are never mutated",
  },
  { feature: "errorBoundary", verdict: "PARTIAL" },
  { feature: "agentLlmNode", verdict: "SUPPORTED" },
  {
    feature: "credentialProviders",
    verdict: "EXTENSION-POINT",
    detail:
      "credential resolution runs through the shared engine resolver: model and filesystem providers are native, additional providers resolve through a host-registered secret-service registry, and an unbound provider fails closed",
  },
  {
    feature: "embeddings",
    verdict: "SUPPORTED",
    detail: "embedding model carried as agent config (R1)",
  },
  {
    feature: "vectorStores",
    verdict: "SUPPORTED",
    detail:
      "in-memory baseline native; pgvector, redis, upstash, qdrant, pinecone, supabase, mongodb, libsql, and chroma via host-bound mastra-native constructors; age/graph via custom MastraVector stores over a host driver; an unbound provider fails closed",
  },
  {
    feature: "memoryStorage",
    verdict: "SUPPORTED",
    detail:
      "in-memory, libsql, and pg native; mongodb, upstash, cloud, d1, dynamodb, convex, astra, and redis via host-bound mastra-native storage constructors; an unbound provider fails closed",
  },
  {
    feature: "processorVariants",
    verdict: "SUPPORTED",
    detail:
      "mastra input/output variants that are JSON-config-safe: tokenCostControl and modelSelection on input; batchParts, providerHistoryCompat, cyberRefusalHandler, prefillErrorHandler, streamErrorRetry, and unsupportedFileHandler on output",
  },
  {
    feature: "ragChains",
    verdict: "SUPPORTED",
    detail: "qa/basic/summarization chains compile to mastra workflow steps",
  },
  {
    feature: "knowledgeBases",
    verdict: "SUPPORTED",
    detail:
      "document → chunk → embed → store → search lifecycle via the reusable @decaf-ts/integrations knowledge service; in-memory baseline offline, host-bound vector stores/embedders for production, JSON-safe descriptor only",
  },
  {
    feature: "cache",
    verdict: "SUPPORTED",
    detail:
      "general decaf cache service over the reusable @decaf-ts/integrations cache contract; in-memory baseline offline, a Mastra server cache injected through MastraCacheDriver for production, JSON-safe config only, and an unbound provider fails closed",
  },
  {
    feature: "backgroundTasks",
    verdict: "SUPPORTED",
    detail:
      "adapter between Mastra background tasks and the Decaf core/tasks engine: Mastra tasks project into TaskModel documents and back, enqueue/cancel/restart/wait bridge to the bound manager, and an unbound side fails closed",
  },
  {
    feature: "classifier",
    verdict: "EXTENSION-POINT",
    detail:
      "no standalone classifier node/service: Mastra's decision Classifier is reached only through the existing processor/guardrail pipeline, where model-carrying processor nodes resolve their decision model through the host model resolver (resolveProcessorModel / MastraAgentModelAdapter). A host may bind a classifier model there; no concrete workflow authors classifier questions, so none is fabricated",
  },
  {
    feature: "relevance",
    verdict: "EXTENSION-POINT",
    detail:
      "@mastra/core/relevance (RelevanceScoreProvider / MastraAgentRelevanceScorer) is not wrapped. Relevance-based ordering is served through host ports: the RAG rerank node delegates to the host reranker port and the agent scorer node resolves a live scorer through resolveScorer. No concrete workflow needs the standalone relevance provider, so none is fabricated",
  },
  {
    feature: "signals",
    verdict: "NOT-SUPPORTED",
    detail:
      "Mastra agent signals (SignalProvider, Webhook/Task/Goal signal providers) are live-Agent, thread-state runtime constructs, not JSON-safe document surfaces; decaf documents never carry live agents. The engine already emits its own execution signals over the event emitter and run bus, and no concrete workflow needs Mastra agent signals, so none is faked",
  },
  {
    feature: "notifications",
    verdict: "NOT-SUPPORTED",
    detail:
      "Mastra's notification inbox (NotificationsStorage, delivery policy, dispatcher, notification tool) is a server-level thread inbox bound to Mastra storage domains and live agent threads. decaf already has execution events, the run bus, channels and HITL, and no concrete workflow needs the Mastra notification inbox, so none is faked",
  },
  {
    feature: "inputProcessors",
    verdict: "SUPPORTED",
    detail:
      "mastra's input-processing pipeline applied as per-run agent overrides (SAA-836 M5)",
  },
  {
    feature: "outputProcessors",
    verdict: "SUPPORTED",
    detail:
      "mastra's output-processing pipeline applied as per-run agent overrides (SAA-836 M5)",
  },
  {
    feature: "guardrails",
    verdict: "SUPPORTED",
    detail:
      "guardrail kinds compose with the output-processor pipeline; tripwire aborts map to FAILED",
  },
  {
    feature: "humanInTheLoop",
    verdict: "SUPPORTED",
    detail:
      "core.agent.hitl suspends/resumes via mastra's native suspend/resume step semantics",
  },
  {
    feature: "mcpServerTrigger",
    verdict: "EXTENSION-POINT",
    detail:
      "host-supplied @mastra/mcp server surface; the trigger fails closed without it",
  },
  {
    feature: "scheduleTrigger",
    verdict: "SUPPORTED",
    detail:
      "schedule trigger nodes declare mastra's native scheduled-workflow schedule (validated with mastra's own validateCron); the scheduler starts runs on each cron fire",
  },
  {
    feature: "channelTriggers",
    verdict: "EXTENSION-POINT",
    detail:
      "slack/discord/telegram/teams trigger nodes over host-supplied mastra channel adapters (the adapter catalog is metadata-only); fail closed without the host surface",
  },
  {
    feature: "channelResponses",
    verdict: "EXTENSION-POINT",
    detail:
      "matching response nodes post the reply to the same conversation binding via the host-supplied mastra channel delivery surface; fail closed without it",
  },
  {
    feature: "voice",
    verdict: "EXTENSION-POINT",
    detail:
      "voice node resolves mastra's VoiceConfig shape through a host-supplied voice surface (agent getVoice); @mastra/voice-* providers are not vendored, so it fails closed without the host factory",
  },
  {
    feature: "agentToolBuilders",
    verdict: "SUPPORTED",
    detail:
      "MastraAgentBuilder/MastraToolBuilder produce validated canonical documents for agent and tool nodes with mastra zone wiring",
  },
  {
    feature: "runtimeEngineLoading",
    verdict: "SUPPORTED",
    detail:
      "the backend host loads the mastra/dagster engine backends through runtime dynamic imports, so a consumer of one engine never loads the other",
  },
  {
    feature: "dynamicTopology",
    verdict: "NOT-SUPPORTED",
    detail: "recompile on document fingerprint change",
  },
  { feature: "durableExecution", verdict: "SUPPORTED" },
  {
    feature: "aiStepSurfaces",
    verdict: "EXTENSION-POINT",
    detail: "projected read-only via node metadata; no shared type changes",
  },
  {
    feature: "workflowList",
    verdict: "SUPPORTED",
    detail: "over the compiled-workflow cache",
  },
  {
    feature: "workflowLookup",
    verdict: "SUPPORTED",
    detail: "over the compiled-workflow cache",
  },
  {
    feature: "workflowRun",
    verdict: "SUPPORTED",
    detail: "executes a compiled canonical document on the wired Mastra runtime",
  },
  {
    feature: "workflowCreate",
    verdict: "SUPPORTED",
    detail:
      "compile a canonical document and register it on the wired Mastra runtime (real addWorkflow)",
  },
  {
    feature: "workflowUpdate",
    verdict: "SUPPORTED",
    detail:
      "recompile and replace the live registration (real removeWorkflow then addWorkflow)",
  },
  {
    feature: "workflowDelete",
    verdict: "SUPPORTED",
    detail: "remove the live registration (real removeWorkflow)",
  },
  {
    feature: "workflowRegistryList",
    verdict: "SUPPORTED",
    detail: "list the registered workflows (real listWorkflows)",
  },
  {
    feature: "workflowRegistryLookup",
    verdict: "SUPPORTED",
    detail: "read a registered workflow (real getWorkflow)",
  },
  {
    feature: "workflowSerialize",
    verdict: "SUPPORTED",
    detail: "the real Workflow.serializedStepGraph of a registered workflow",
  },
  {
    feature: "workflowPersist",
    verdict: "NOT-SUPPORTED",
    detail:
      "real addDynamicWorkflow persists only agent/tool-referenced steps; the canonical translation emits host code steps",
  },
  {
    feature: "workflowVersion",
    verdict: "EXTENSION-POINT",
    detail:
      "Mastra has no native workflow version; the wrapper tracks the canonical document fingerprint",
  },
  {
    feature: "metricsRuns",
    verdict: "SUPPORTED",
    detail:
      "read-only agent run metrics over the host-provided Mastra storage; fails closed when the storage or its workflows domain is absent",
  },
  {
    feature: "metricsScores",
    verdict: "SUPPORTED",
    detail:
      "read-only per-run score metrics over the host-provided Mastra storage; fails closed when the scores domain is absent",
  },
  {
    feature: "metricsTraces",
    verdict: "SUPPORTED",
    detail:
      "read-only per-run trace spans over the host-provided Mastra observability domain; fails closed when the domain is absent",
  },
  // P2-09 capability-manifest refresh: the abstractions P2-01..P2-07 added
  // wrappers for, plus the areas the full API-surface coverage table classifies.
  {
    feature: "mastraRuntime",
    verdict: "SUPPORTED",
    detail:
      "the Mastra runtime root (Mastra class, workflow registry/engine bootstrap) is wrapped by MastraGraphExecutionBackend and MastraWorkflowManager and loaded only through the runtime engine loader",
  },
  {
    feature: "agentAuthoring",
    verdict: "SUPPORTED",
    detail:
      "agent authoring (model, tools, hooks, skills, memory, processors, scorers, sub-agents and workspace zones) is expressed through the core.agent.* node family, MastraAgentBuilder and MastraAgentZones",
  },
  {
    feature: "agentHooks",
    verdict: "SUPPORTED",
    detail:
      "before/after tool hooks and delegation hooks are wrapped by core.agent.hook, core.agent.toolDeny and core.agent.delegationHook",
  },
  {
    feature: "agentSkills",
    verdict: "SUPPORTED",
    detail:
      "skills and skill selection are wrapped by core.agent.skill and core.agent.skillSelector",
  },
  {
    feature: "workspace",
    verdict: "SUPPORTED",
    detail:
      "a first-class GraphWorkspace model/service/repository/scope plus MastraWorkspaceService materialize local filesystem/sandbox workspaces at execution time; other providers are host extension points that fail closed",
  },
  {
    feature: "memorySemantics",
    verdict: "SUPPORTED",
    detail:
      "a first-class GraphMemoryConfig carries thread, working-memory and semantic-recall settings; MastraMemory converts it to Mastra's Memory config and provider selection",
  },
  {
    feature: "a2a",
    verdict: "PARTIAL",
    detail:
      "the A2A client protocol is wrapped by the reusable @decaf-ts/integrations a2a client/service and the core.agent.a2a node; external A2A servers and protocol-version negotiation stay host-owned",
  },
  {
    feature: "browser",
    verdict: "SUPPORTED",
    detail:
      "the reusable @decaf-ts/integrations BrowserService plus the core.io.browser node drive launch/navigate/snapshot/click/fill/tabs/cookies; an unbound provider fails closed",
  },
  {
    feature: "datasets",
    verdict: "PARTIAL",
    detail:
      "read-only dataset, dataset-item and dataset-version models project over Mastra's storage rows; Mastra owns datasets as the source of truth and write paths are not exposed",
  },
  {
    feature: "evalRuns",
    verdict: "PARTIAL",
    detail:
      "MastraEvalModels and MastraEvalRunService expose read-only eval/experiment rows over host-bound Mastra storage; dataset mutation and experiment authoring stay host-owned",
  },
  {
    feature: "schemaConversion",
    verdict: "SUPPORTED",
    detail:
      "MastraSchemaConverter and MastraModelSchemaConverter translate decaf model schemas to Mastra's schema surface",
  },
  {
    feature: "typeSurface",
    verdict: "SUPPORTED",
    detail:
      "the @mastra/core type declarations are consumed by the decaf wrappers; they are type-only and never leak live instances into a document",
  },
  {
    feature: "errorMapping",
    verdict: "PARTIAL",
    detail:
      "Mastra error classes are mapped onto the decaf GraphError hierarchy at the wrapper boundary; not every Mastra error subtype is surfaced individually",
  },
  {
    feature: "authIntegration",
    verdict: "PARTIAL",
    detail:
      "engine auth and @decaf-ts/integrations/nest Keycloak cover authentication; Mastra's own auth/ee surface is not wrapped",
  },
  {
    feature: "storageDomains",
    verdict: "PARTIAL",
    detail:
      "the decaf adapter/repository layer wraps the workflow, replay, cache, pin and workspace domains it needs; Mastra's auxiliary storage domains (favorites, prompt blocks, dashboards, mcp clients/servers, scorer definitions, skills) are reached only through host-bound Mastra storage where required",
  },
  {
    feature: "predicateDsl",
    verdict: "PARTIAL",
    detail:
      "graph conditions are bridged through MastraConditionBridge and evaluateConditionSync; Mastra's general predicate DSL is not exposed",
  },
  {
    feature: "processorProvider",
    verdict: "PARTIAL",
    detail:
      "JSON-safe processor variants are wrapped by core.agent.inputProcessor/outputProcessor; arbitrary Mastra processor providers are host-owned",
  },
  {
    feature: "toolProvider",
    verdict: "PARTIAL",
    detail:
      "JSON-safe tool configuration is wrapped by MastraToolConfig and MastraToolBuilder; arbitrary Mastra tool providers are host-owned",
  },
  {
    feature: "telemetry",
    verdict: "PARTIAL",
    detail:
      "engine observability feeds Mastra telemetry spans and the OUR-node exporter; Mastra's standalone telemetry entrypoint is not exposed directly",
  },
  {
    feature: "deployer",
    verdict: "NOT-SUPPORTED",
    detail:
      "decaf deployment is outside the graph engine's scope; no Mastra Deployer wrapper or node",
  },
  {
    feature: "harness",
    verdict: "NOT-SUPPORTED",
    detail:
      "Mastra harness is a host-level agent test/scaffolding surface; no concrete workflow needs it and decaf uses its own test harness",
  },
  {
    feature: "editor",
    verdict: "NOT-SUPPORTED",
    detail:
      "Mastra editor/agent-builder UI is not part of the backend-only as-graph module; the graph editor lives in for-angular",
  },
];

/**
 * The wrap verdict used by the `@mastra/core` area-coverage table (report 05
 * §5.3 / 08 §7.2). `WRAPPED` means a decaf facade exposes the whole area,
 * `PARTIAL` means some of it is reachable through another wrapped path,
 * `EXTENSION-POINT` means it is reachable only through a declared host port, and
 * `NOT-SUPPORTED` means it is deliberately not exposed with a recorded reason.
 */
export type MastraAreaWrapVerdict =
  | "WRAPPED"
  | "PARTIAL"
  | "EXTENSION-POINT"
  | "NOT-SUPPORTED";

/**
 * One `@mastra/core` subpath classification for the full API-surface coverage
 * table (report 05 §5.3 / 08 §7.2). The row records the honest wrap verdict and
 * a reason, and points at the matching {@link MASTRA_FEATURE_CAPABILITIES}
 * feature row so the capability projection and the coverage table cannot drift.
 */
export interface MastraAreaCoverage {
  /** The pinned `@mastra/core` subpath, e.g. `@mastra/core/signals`. */
  subpath: string;
  /** The short area name from report 05 §2.5. */
  area: string;
  /** The honest wrap verdict for the whole subpath. */
  verdict: MastraAreaWrapVerdict;
  /** The matching {@link MastraFeatureCapability} feature name. */
  capability: string;
  /** Why the subpath resolves to this verdict, including what decaf uses instead. */
  reason: string;
}

/**
 * The P2-08 signals/notifications/classifier/relevance classification (report 05
 * §2.5, OD5). OD5 defaults these P3 areas to an explicit verdict rather than a
 * fake wrapper: `classifier` and `relevance` are reachable only through existing
 * host extension points, while `signals` and `notifications` are not exposed at
 * all because no concrete workflow needs Mastra's live-agent runtime constructs.
 * The full `MastraApiSurface` coverage test (P2-09) extends this table into the
 * complete subpath enumeration.
 */
export const MASTRA_AREA_COVERAGE: readonly MastraAreaCoverage[] = [
  {
    subpath: "@mastra/core/classifier",
    area: "classifier",
    verdict: "EXTENSION-POINT",
    capability: "classifier",
    reason:
      "Mastra's decision Classifier is reached only through the existing processor/guardrail pipeline, where model-carrying processor nodes resolve their decision model through the host model resolver (resolveProcessorModel / MastraAgentModelAdapter); there is no standalone decaf classifier node/service and no concrete workflow authors classifier questions.",
  },
  {
    subpath: "@mastra/core/relevance",
    area: "relevance",
    verdict: "EXTENSION-POINT",
    capability: "relevance",
    reason:
      "Relevance-based ordering is served through host ports (the RAG rerank node delegates to the host reranker port; the agent scorer node resolves a live scorer through resolveScorer). The @mastra/core/relevance RelevanceScoreProvider/MastraAgentRelevanceScorer surface itself is not wrapped and no concrete workflow needs it.",
  },
  {
    subpath: "@mastra/core/signals",
    area: "signals",
    verdict: "NOT-SUPPORTED",
    capability: "signals",
    reason:
      "Mastra agent signals (SignalProvider, Webhook/Task/Goal signal providers) are live-Agent, thread-state runtime constructs, not JSON-safe document surfaces; decaf documents never carry live agents. The engine already exposes execution signals over its own event emitter and run bus, and no concrete workflow needs Mastra agent signals.",
  },
  {
    subpath: "@mastra/core/notifications",
    area: "notifications",
    verdict: "NOT-SUPPORTED",
    capability: "notifications",
    reason:
      "Mastra's notification inbox (NotificationsStorage, delivery policy, dispatcher, notification tool) is a server-level thread inbox bound to Mastra storage domains and live agent threads. decaf already has execution events, the run bus, channels and HITL, and no concrete workflow needs the Mastra notification inbox.",
  },
];

/**
 * One row of the full `@mastra/core` API-surface coverage table (report 05 §5.3
 * / 08 §7.2). Unlike {@link MastraAreaCoverage}, which was scoped to the four
 * P2-08 P3 areas, this table covers every public export subpath of the pinned
 * `@mastra/core`. A row groups one abstraction and lists every pin subpath it
 * classifies, so a version bump that adds a subpath fails the
 * `MastraApiSurface` coverage test until it is explicitly classified.
 */
export interface MastraApiSurfaceArea {
  /** The short abstraction name, e.g. `agent`. */
  area: string;
  /** The honest wrap verdict for the abstraction. */
  verdict: MastraAreaWrapVerdict;
  /** Why the abstraction resolves to this verdict, including what decaf uses instead. */
  reason: string;
  /** Every pinned `@mastra/core` export subpath classified by this row. */
  exports: readonly string[];
  /**
   * The matching {@link MASTRA_FEATURE_CAPABILITIES} row, when the abstraction
   * has a capability entry. The coverage test enforces that the area verdict and
   * the feature verdict agree (with `WRAPPED` mapping to `SUPPORTED`).
   */
  capability?: string;
}

/**
 * The full `@mastra/core` public API-surface classification (P2-09 / report 05
 * §5.3). Every export subpath of the pinned version appears in exactly one row;
 * the `MastraApiSurface` coverage test enumerates the pinned package's export
 * map and fails on any unclassified, duplicate, or stale subpath.
 *
 * Verdicts follow §5.3: `WRAPPED` means a decaf facade exposes the whole
 * abstraction, `PARTIAL` means only a subset is reachable (often through
 * another wrapped path), `EXTENSION-POINT` means it is reachable only through a
 * declared host port, and `NOT-SUPPORTED` means it is deliberately not exposed
 * with a recorded reason. No abstraction is claimed wrapped unless a concrete
 * decaf wrapper exists.
 */
export const MASTRA_API_SURFACE_COVERAGE: readonly MastraApiSurfaceArea[] = [
  {
    area: "a2a",
    verdict: "PARTIAL",
    capability: "a2a",
    exports: [
      "@mastra/core/a2a",
      "@mastra/core/a2a/client",
      "@mastra/core/a2a/v1",
    ],
    reason:
      "The A2A client protocol is wrapped by the reusable @decaf-ts/integrations a2a client/service and the core.agent.a2a node. External A2A servers, the A2A server surface and protocol-version negotiation stay host-owned.",
  },
  {
    area: "agent",
    verdict: "WRAPPED",
    capability: "agentAuthoring",
    exports: ["@mastra/core/agent"],
    reason:
      "Agent authoring (model, tools, hooks, skills, memory, processors, scorers, sub-agents and workspace zones) is wrapped by the core.agent.* node family, MastraAgentBuilder and MastraAgentZones.",
  },
  {
    area: "agent-builder",
    verdict: "EXTENSION-POINT",
    capability: "builders",
    exports: ["@mastra/core/agent-builder/ee"],
    reason:
      "The builder surface is reachable only through MastraAgentBuilder/MastraToolBuilder, which emit validated canonical documents; the EE agent-builder runtime is not vendored.",
  },
  {
    area: "agent-controller",
    verdict: "NOT-SUPPORTED",
    exports: ["@mastra/core/agent-controller"],
    reason:
      "The server-side AgentController is not wrapped. decaf drives agents through core.agent nodes and the engine backend, not a controller object.",
  },
  {
    area: "agent-durable",
    verdict: "EXTENSION-POINT",
    capability: "suspendResume",
    exports: ["@mastra/core/agent/durable"],
    reason:
      "Durable-agent execution is reachable only through the backend's optional native suspend/resume extension; the Mastra DurableAgent runtime class is not exposed as a document surface.",
  },
  {
    area: "agent-message-list",
    verdict: "PARTIAL",
    exports: ["@mastra/core/agent/message-list"],
    reason:
      "Message-list types and config are consumed by the wrapped agent runtime through MastraAgentStepHandler; no first-class decaf message-list model is authored.",
  },
  {
    area: "auth",
    verdict: "PARTIAL",
    capability: "authIntegration",
    exports: ["@mastra/core/auth", "@mastra/core/auth/ee"],
    reason:
      "Authentication is served by the engine auth layer and @decaf-ts/integrations/nest Keycloak; Mastra's own auth/auth-ee surface is not wrapped.",
  },
  {
    area: "background-tasks",
    verdict: "WRAPPED",
    capability: "backgroundTasks",
    exports: ["@mastra/core/background-tasks"],
    reason:
      "MastraBackgroundTasksAdapter projects Mastra background tasks onto the Decaf core/tasks engine (TaskModel documents) in both directions and fails closed when either side is unbound.",
  },
  {
    area: "base",
    verdict: "NOT-SUPPORTED",
    exports: ["@mastra/core/base"],
    reason:
      "Mastra's base classes are an internal inheritance surface; decaf wrappers extend the decaf service/model/error hierarchies instead.",
  },
  {
    area: "browser",
    verdict: "WRAPPED",
    capability: "browser",
    exports: ["@mastra/core/browser"],
    reason:
      "The reusable @decaf-ts/integrations BrowserService plus the core.io.browser node wrap launch, navigate, snapshot, screenshot, click, fill, press, select, wait, evaluate, tabs and cookies; an unbound provider fails closed.",
  },
  {
    area: "bundler",
    verdict: "NOT-SUPPORTED",
    exports: ["@mastra/core/bundler"],
    reason:
      "Mastra's bundler is a build-time deployment concern outside the graph engine's scope; decaf uses its own build pipeline.",
  },
  {
    area: "cache",
    verdict: "WRAPPED",
    capability: "cache",
    exports: ["@mastra/core/cache"],
    reason:
      "MastraCacheAdapter binds Mastra's server cache to the reusable @decaf-ts/integrations cache contract, keeping live caches out of documents and failing closed when unbound.",
  },
  {
    area: "channels",
    verdict: "EXTENSION-POINT",
    capability: "channelTriggers",
    exports: ["@mastra/core/channels"],
    reason:
      "Slack/Discord/Telegram/Teams trigger and response nodes run over host-supplied Mastra channel adapters; the adapter catalogue is metadata-only and an unbound host surface fails closed.",
  },
  {
    area: "classifier",
    verdict: "EXTENSION-POINT",
    capability: "classifier",
    exports: ["@mastra/core/classifier"],
    reason:
      "Mastra's decision Classifier is reached only through the existing processor/guardrail pipeline, where model-carrying processor nodes resolve their decision model through the host model resolver; no standalone classifier node exists.",
  },
  {
    area: "coding-agent",
    verdict: "NOT-SUPPORTED",
    exports: ["@mastra/core/coding-agent"],
    reason:
      "The coding-agent runtime is a host application surface; no concrete graph workflow needs it and no decaf wrapper is fabricated.",
  },
  {
    area: "datasets",
    verdict: "PARTIAL",
    capability: "datasets",
    exports: ["@mastra/core/datasets"],
    reason:
      "MastraDatasetModels project read-only dataset, dataset-item and dataset-version rows over Mastra storage; Mastra owns the data and write paths are not exposed.",
  },
  {
    area: "deployer",
    verdict: "NOT-SUPPORTED",
    capability: "deployer",
    exports: ["@mastra/core/deployer"],
    reason:
      "decaf deployment is outside the engine's scope; there is no Mastra Deployer wrapper or node.",
  },
  {
    area: "di",
    verdict: "NOT-SUPPORTED",
    exports: ["@mastra/core/di"],
    reason:
      "Mastra's DI container is not wrapped; decaf uses @decaf-ts/injectable-decorators for dependency injection.",
  },
  {
    area: "editor",
    verdict: "NOT-SUPPORTED",
    capability: "editor",
    exports: ["@mastra/core/editor"],
    reason:
      "The Mastra editor surface is a UI package; as-graph is backend-only and the graph editor lives in for-angular.",
  },
  {
    area: "error",
    verdict: "PARTIAL",
    capability: "errorMapping",
    exports: ["@mastra/core/error"],
    reason:
      "Mastra error classes are mapped onto the decaf GraphError hierarchy at the wrapper boundary; not every Mastra error subtype is surfaced individually.",
  },
  {
    area: "evals",
    verdict: "PARTIAL",
    capability: "evalRuns",
    exports: ["@mastra/core/evals", "@mastra/core/evals/scoreTraces"],
    reason:
      "MastraEvalModels and MastraEvalRunService expose read-only eval/experiment and score-trace rows over host-bound Mastra storage; dataset mutation and experiment authoring stay host-owned.",
  },
  {
    area: "events",
    verdict: "WRAPPED",
    capability: "runEventStream",
    exports: ["@mastra/core/events"],
    reason:
      "MastraEventBridge maps Mastra fullStream events onto the shared run event envelopes and run bus, replayed over SSE.",
  },
  {
    area: "features",
    verdict: "NOT-SUPPORTED",
    exports: ["@mastra/core/features"],
    reason:
      "Mastra's feature-flag surface is not wrapped; decaf uses the reusable @decaf-ts/integrations feature-flags service.",
  },
  {
    area: "harness",
    verdict: "NOT-SUPPORTED",
    capability: "harness",
    exports: ["@mastra/core/harness"],
    reason:
      "Mastra harness is a host-level agent test/scaffolding surface; no concrete workflow needs it and decaf uses its own test harness.",
  },
  {
    area: "hooks",
    verdict: "WRAPPED",
    capability: "agentHooks",
    exports: ["@mastra/core/hooks"],
    reason:
      "Before/after tool hooks and delegation hooks are wrapped by core.agent.hook, core.agent.toolDeny and core.agent.delegationHook.",
  },
  {
    area: "integration",
    verdict: "NOT-SUPPORTED",
    exports: ["@mastra/core/integration"],
    reason:
      "Mastra's integration-package surface is not an engine abstraction; provider integrations are wrapped individually where a concrete wrapper exists.",
  },
  {
    area: "knowledge",
    verdict: "WRAPPED",
    capability: "knowledgeBases",
    exports: ["@mastra/core/knowledge"],
    reason:
      "The reusable @decaf-ts/integrations knowledge service and the core.agent.knowledge node wrap the document → chunk → embed → store → search lifecycle with a JSON-safe descriptor only.",
  },
  {
    area: "license",
    verdict: "NOT-SUPPORTED",
    exports: ["@mastra/core/license"],
    reason:
      "Mastra license gating is a vendor concern; decaf does not wrap or enforce it.",
  },
  {
    area: "llm",
    verdict: "WRAPPED",
    capability: "agentLlmNode",
    exports: ["@mastra/core/llm"],
    reason:
      "MastraAgentModelAdapter wraps model selection and routing for the agent LLM node.",
  },
  {
    area: "logger",
    verdict: "NOT-SUPPORTED",
    exports: ["@mastra/core/logger"],
    reason:
      "Mastra's logger is not wrapped; decaf uses @decaf-ts/logging for engine and wrapper logging.",
  },
  {
    area: "loop",
    verdict: "WRAPPED",
    capability: "whileUntil",
    exports: ["@mastra/core/loop", "@mastra/core/loop/server"],
    reason:
      "while/until/dowhile/dountil loops and core.flow.break compile to native Mastra loop steps with a break sentinel.",
  },
  {
    area: "mastra",
    verdict: "WRAPPED",
    capability: "mastraRuntime",
    exports: ["@mastra/core", "@mastra/core/mastra"],
    reason:
      "The Mastra runtime root is wrapped by MastraGraphExecutionBackend and MastraWorkflowManager and loaded only through the runtime engine loader.",
  },
  {
    area: "mcp",
    verdict: "EXTENSION-POINT",
    capability: "mcpServerTrigger",
    exports: ["@mastra/core/mcp"],
    reason:
      "The MCP server trigger runs over a host-supplied @mastra/mcp server surface and fails closed without it.",
  },
  {
    area: "memory",
    verdict: "WRAPPED",
    capability: "memoryStorage",
    exports: ["@mastra/core/memory"],
    reason:
      "MastraMemory resolves a first-class GraphMemoryConfig into a live Mastra Memory with the native libsql/pg/in-memory storage matrix; other providers are host-bound and fail closed.",
  },
  {
    area: "notifications",
    verdict: "NOT-SUPPORTED",
    capability: "notifications",
    exports: ["@mastra/core/notifications"],
    reason:
      "Mastra's notification inbox is a server-level thread inbox bound to Mastra storage domains and live agent threads. decaf already has execution events, the run bus, channels and HITL, and no concrete workflow needs it.",
  },
  {
    area: "observability",
    verdict: "WRAPPED",
    capability: "engineObservability",
    exports: [
      "@mastra/core/observability",
      "@mastra/core/observability/context-storage",
    ],
    reason:
      "MastraObservability catches every engine signal, defaults to langfuse, and the OUR-node exporter scopes decaf-owned signals separately from engine-internal signals.",
  },
  {
    area: "package",
    verdict: "NOT-SUPPORTED",
    exports: ["@mastra/core/package.json"],
    reason:
      "The package metadata export is not a runtime API surface; it is classified only so the pinned export map is fully covered.",
  },
  {
    area: "predicate",
    verdict: "PARTIAL",
    capability: "predicateDsl",
    exports: ["@mastra/core/predicate"],
    reason:
      "Graph conditions are bridged through MastraConditionBridge and evaluateConditionSync; Mastra's general predicate DSL is not exposed.",
  },
  {
    area: "processor-provider",
    verdict: "PARTIAL",
    capability: "processorProvider",
    exports: ["@mastra/core/processor-provider"],
    reason:
      "JSON-safe processor variants are wrapped by core.agent.inputProcessor/outputProcessor; arbitrary Mastra processor providers are host-owned.",
  },
  {
    area: "processors",
    verdict: "WRAPPED",
    capability: "inputProcessors",
    exports: ["@mastra/core/processors"],
    reason:
      "MastraAgentProcessors wraps Mastra's input/output processor and guardrail pipelines as per-run agent overrides, including tripwire → FAILED mapping.",
  },
  {
    area: "relevance",
    verdict: "EXTENSION-POINT",
    capability: "relevance",
    exports: ["@mastra/core/relevance"],
    reason:
      "Relevance ordering is served by the RAG rerank node's host reranker port and the agent scorer node's resolveScorer; the relevance providers themselves are not wrapped and no concrete workflow needs them.",
  },
  {
    area: "request-context",
    verdict: "NOT-SUPPORTED",
    exports: ["@mastra/core/request-context"],
    reason:
      "Mastra's request context is not wrapped; decaf's Context and workspace scope carry request, tenant and auth state through the engine.",
  },
  {
    area: "schedules",
    verdict: "WRAPPED",
    capability: "scheduleTrigger",
    exports: ["@mastra/core/schedules"],
    reason:
      "Schedule trigger nodes declare Mastra's native scheduled-workflow schedule, validated with Mastra's own validateCron, and the scheduler starts runs on each fire.",
  },
  {
    area: "schema",
    verdict: "WRAPPED",
    capability: "schemaConversion",
    exports: ["@mastra/core/schema"],
    reason:
      "MastraSchemaConverter and MastraModelSchemaConverter translate decaf model schemas to Mastra's schema surface.",
  },
  {
    area: "server",
    verdict: "NOT-SUPPORTED",
    exports: ["@mastra/core/server"],
    reason:
      "Mastra's server surface is not wrapped; as-graph is served through its own NestJS integration and controllers.",
  },
  {
    area: "signals",
    verdict: "NOT-SUPPORTED",
    capability: "signals",
    exports: ["@mastra/core/signals"],
    reason:
      "Mastra agent signals are live-Agent, thread-state runtime constructs, not JSON-safe document surfaces. The engine emits its own execution signals over the event emitter and run bus, and no concrete workflow needs Mastra agent signals.",
  },
  {
    area: "skills",
    verdict: "WRAPPED",
    capability: "agentSkills",
    exports: ["@mastra/core/skills"],
    reason:
      "Skills and skill selection are wrapped by core.agent.skill and core.agent.skillSelector.",
  },
  {
    area: "storage",
    verdict: "WRAPPED",
    capability: "layeredPersistence",
    exports: ["@mastra/core/storage", "@mastra/core/storage/constants"],
    reason:
      "Gate-A-approved per-layer routing wraps workflows, replays, cache, pins and workspace persistence through the decaf adapter/repository layer, with host adapters overriding through MASTRA__PERSISTENCE__*.",
  },
  {
    area: "storage-domains",
    verdict: "PARTIAL",
    capability: "storageDomains",
    exports: [
      "@mastra/core/storage/dashboards",
      "@mastra/core/storage/domains/agents",
      "@mastra/core/storage/domains/mcp-clients",
      "@mastra/core/storage/domains/mcp-servers",
      "@mastra/core/storage/domains/prompt-blocks",
      "@mastra/core/storage/domains/scorer-definitions",
      "@mastra/core/storage/domains/skills",
      "@mastra/core/storage/domains/favorites",
      "@mastra/core/storage/domains/workspaces",
    ],
    reason:
      "The decaf adapter/repository layer wraps the workflow, replay, cache, pin and workspace domains it needs. Mastra's auxiliary storage domains (favorites, prompt blocks, dashboards, mcp clients/servers, scorer definitions, skills) are reached only through host-bound Mastra storage where required, not projected as decaf models.",
  },
  {
    area: "stream",
    verdict: "WRAPPED",
    capability: "runEventStream",
    exports: ["@mastra/core/stream"],
    reason:
      "MastraEventBridge maps the Mastra stream onto the shared run event envelopes and run bus, replayed over SSE.",
  },
  {
    area: "telemetry",
    verdict: "PARTIAL",
    capability: "telemetry",
    exports: ["@mastra/core/telemetry"],
    reason:
      "Engine observability feeds Mastra telemetry spans and the OUR-node exporter; Mastra's standalone telemetry entrypoint is not exposed directly.",
  },
  {
    area: "test-utils",
    verdict: "NOT-SUPPORTED",
    exports: ["@mastra/core/test-utils/llm-mock"],
    reason:
      "Mastra's LLM mock is a test utility; decaf tests use their own fixtures and this surface is not part of the engine.",
  },
  {
    area: "tool-loop-agent",
    verdict: "NOT-SUPPORTED",
    exports: ["@mastra/core/tool-loop-agent"],
    reason:
      "Tool-loop-agent runtime is not wrapped; decaf expresses agent/tool loops through the core.agent.tool and flow nodes.",
  },
  {
    area: "tool-provider",
    verdict: "PARTIAL",
    capability: "toolProvider",
    exports: ["@mastra/core/tool-provider"],
    reason:
      "JSON-safe tool configuration is wrapped by MastraToolConfig and MastraToolBuilder; arbitrary Mastra tool providers are host-owned.",
  },
  {
    area: "tools",
    verdict: "WRAPPED",
    capability: "agentToolBuilders",
    exports: ["@mastra/core/tools", "@mastra/core/tools/is-vercel-tool"],
    reason:
      "The tool abstraction is wrapped by core.agent.tool, MastraToolBuilder and the @tool decorator; the Vercel-tool detector is an internal helper of that surface.",
  },
  {
    area: "tts",
    verdict: "EXTENSION-POINT",
    capability: "voice",
    exports: ["@mastra/core/tts"],
    reason:
      "TTS is reachable only through the host-supplied voice surface used by core.agent.voice; @mastra/voice-* providers are not vendored and the node fails closed without the host factory.",
  },
  {
    area: "types",
    verdict: "WRAPPED",
    capability: "typeSurface",
    exports: ["@mastra/core/types"],
    reason:
      "The @mastra/core type declarations are consumed by the decaf wrappers; they are type-only and never leak live instances into a document.",
  },
  {
    area: "utils",
    verdict: "NOT-SUPPORTED",
    exports: [
      "@mastra/core/utils",
      "@mastra/core/utils/zod-to-json",
      "@mastra/core/utils/collect-tool-mocks",
      "@mastra/core/utils/safe-stringify",
    ],
    reason:
      "Mastra's internal helper exports are not a public abstraction; decaf uses its own shared utilities and never depends on them directly.",
  },
  {
    area: "vector",
    verdict: "WRAPPED",
    capability: "vectorStores",
    exports: ["@mastra/core/vector", "@mastra/core/vector/filter"],
    reason:
      "MastraVectorStore wraps the native in-memory/pgvector/redis/upstash/qdrant/pinecone/supabase/mongodb/libsql/chroma stores and the custom AGE/Graph stores over a host driver, failing closed when unbound.",
  },
  {
    area: "voice",
    verdict: "EXTENSION-POINT",
    capability: "voice",
    exports: ["@mastra/core/voice"],
    reason:
      "Voice resolves Mastra's VoiceConfig through a host-supplied voice surface; @mastra/voice-* providers are not vendored and the node fails closed without the host factory.",
  },
  {
    area: "workflows",
    verdict: "WRAPPED",
    capability: "workflowRun",
    exports: [
      "@mastra/core/workflows",
      "@mastra/core/workflows/builder",
      "@mastra/core/workflows/evented",
      "@mastra/core/workflows/_constants",
    ],
    reason:
      "MastraWorkflowCompiler compiles canonical documents to native Mastra workflows, and MastraWorkflowManager wraps run/create/update/delete/list/lookup/serialize over the live runtime. Dynamic workflow persistence is the one excluded feature (workflowPersist).",
  },
  {
    area: "worker",
    verdict: "NOT-SUPPORTED",
    exports: ["@mastra/core/worker"],
    reason:
      "Mastra's worker surface is not wrapped; decaf uses the core/workers task execution engine.",
  },
  {
    area: "workspace",
    verdict: "WRAPPED",
    capability: "workspace",
    exports: ["@mastra/core/workspace"],
    reason:
      "A first-class GraphWorkspace model/service/repository/scope plus MastraWorkspaceService and the core.agent.workspace node wrap local filesystem/sandbox workspaces; other providers are host extension points that fail closed.",
  },
];

/**
 * Looks up the API-surface coverage row for a `@mastra/core` subpath or a short
 * area name.
 *
 * @param value - The `@mastra/core` subpath (e.g. `@mastra/core/signals`) or the
 * short area name (e.g. `signals`).
 * @returns The coverage row, or `undefined` for an unclassified value.
 */
export function mastraApiSurfaceAreaOf(
  value: string
): MastraApiSurfaceArea | undefined {
  return MASTRA_API_SURFACE_COVERAGE.find(
    (row) => row.area === value || row.exports.includes(value)
  );
}

/**
 * Returns every export subpath classified by {@link MASTRA_API_SURFACE_COVERAGE},
 * in declaration order. The coverage test uses this to detect duplicate and
 * stale rows against the pinned `@mastra/core` export map.
 *
 * @returns The flat list of classified export subpaths.
 */
export function mastraApiSurfaceExportPaths(): readonly string[] {
  return MASTRA_API_SURFACE_COVERAGE.flatMap((row) => row.exports);
}

/**
 * The three-valued management status a Mastra workflow-management capability row
 * resolves to. Extends the engine-agnostic two-valued
 * {@link GraphBackendCapabilityStatus} with the honest `extension_point` state.
 */
export type MastraWorkflowCapabilityStatus =
  | GraphBackendCapabilityStatus
  | "extension_point";

/**
 * The Mastra workflow-management capability projection (SAA-346): the real
 * `@mastra/core` management operations the driver exposes, each resolved honestly
 * from the exported feature table.
 */
export interface MastraWorkflowManagementCapabilities {
  /** Create (register a translated canonical document) support. */
  create: MastraWorkflowCapabilityStatus;
  /** Update/edit (recompile and replace the registration) support. */
  update: MastraWorkflowCapabilityStatus;
  /** Delete (remove the registration) support. */
  delete: MastraWorkflowCapabilityStatus;
  /** Serialization (real `serializedStepGraph`) support. */
  serialize: MastraWorkflowCapabilityStatus;
  /** Persistence (real `addDynamicWorkflow`) support. */
  persist: MastraWorkflowCapabilityStatus;
  /** Native workflow versioning support. */
  version: MastraWorkflowCapabilityStatus;
}

/**
 * The Mastra metrics-read capability projection (SAA-836 S2): the read-only
 * metrics families the backend serves over the host-provided mastra storage,
 * each resolved honestly from the exported feature table.
 */
export interface MastraMetricsReadCapabilities {
  /** Agent run metrics (list/get) support. */
  runs: MastraWorkflowCapabilityStatus;
  /** Per-run score metrics support. */
  scores: MastraWorkflowCapabilityStatus;
  /** Per-run trace span metrics support. */
  traces: MastraWorkflowCapabilityStatus;
}

/**
 * The full capability projection of the Mastra backend: the engine-agnostic
 * engine surface extended with the SAA-346 workflow-management statuses and the
 * SAA-836 S2 read-only metrics families.
 */
export interface MastraBackendCapabilities extends GraphBackendCapabilities {
  /** Workflow list/lookup plus the management statuses. */
  workflows: GraphBackendCapabilities["workflows"] &
    MastraWorkflowManagementCapabilities;
  /** Read-only metrics families (SAA-836 S2). */
  metrics: MastraMetricsReadCapabilities;
}

/**
 * Resolves a feature row's three-valued management status from the exported
 * table, mapping the wrapper's `SUPPORTED`/`NOT-SUPPORTED`/`EXTENSION-POINT`
 * verdicts onto the projection's lowercase vocabulary.
 *
 * @param feature - The feature row name to resolve.
 * @returns The three-valued management status.
 */
export function mastraCapabilityStatusOf(
  feature: string
): MastraWorkflowCapabilityStatus {
  const verdict = mastraCapabilityOf(feature)?.verdict;
  if (verdict === "SUPPORTED") return "supported";
  if (verdict === "EXTENSION-POINT") return "extension_point";
  // Fail closed (C6): a missing/renamed row or a PARTIAL verdict must never
  // silently resolve to `supported`.
  return "not_supported";
}

/**
 * Engine-agnostic capability projection of the Mastra backend: host-side
 * code execution in the facade sandbox, workflow list/lookup supported over the compiled-workflow cache,
 * and the SAA-346 workflow-management statuses resolved from the exported table.
 *
 * @returns The {@link MastraBackendCapabilities} served by the Mastra backend.
 */
export function resolveMastraCapabilities(): MastraBackendCapabilities {
  return {
    codeMode: "hostSide",
    workflows: {
      list: "supported",
      get: "supported",
      create: mastraCapabilityStatusOf("workflowCreate"),
      update: mastraCapabilityStatusOf("workflowUpdate"),
      delete: mastraCapabilityStatusOf("workflowDelete"),
      serialize: mastraCapabilityStatusOf("workflowSerialize"),
      persist: mastraCapabilityStatusOf("workflowPersist"),
      version: mastraCapabilityStatusOf("workflowVersion"),
    },
    metrics: {
      runs: mastraCapabilityStatusOf("metricsRuns"),
      scores: mastraCapabilityStatusOf("metricsScores"),
      traces: mastraCapabilityStatusOf("metricsTraces"),
    },
  };
}

/**
 * Looks up one capability row by feature name.
 *
 * @param feature - The engine feature name to look up.
 * @returns The capability row, or `undefined` for an unknown feature.
 */
export function mastraCapabilityOf(
  feature: string
): MastraFeatureCapability | undefined {
  return MASTRA_FEATURE_CAPABILITIES.find((row) => row.feature === feature);
}

/**
 * Looks up one `@mastra/core` area-coverage row by subpath or area name.
 *
 * @param subpath - The `@mastra/core` subpath (e.g. `@mastra/core/signals`) or
 * the short area name (e.g. `signals`).
 * @returns The coverage row, or `undefined` for an unclassified subpath.
 */
export function mastraAreaCoverageOf(
  subpath: string
): MastraAreaCoverage | undefined {
  return MASTRA_AREA_COVERAGE.find(
    (row) => row.subpath === subpath || row.area === subpath
  );
}
