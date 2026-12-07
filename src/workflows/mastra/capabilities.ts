/**
 * @module as-graph/workflows/mastra/capabilities
 * @summary Capability coverage matrix for the Mastra fixture set
 * (SAA-1545 §5.2).
 * @description Accounts for every `MASTRA_FEATURE_CAPABILITIES` row with either
 * a focused graph fixture or an explicit deterministic conformance scenario.
 * Unsupported rows stay visible with their fail-closed behaviour and reason;
 * no row is omitted or implied by a neighbouring fixture.
 */
import {
  MASTRA_FEATURE_CAPABILITIES,
  type MastraFeatureVerdict,
} from "../../mastra/MastraCapabilities";

/** The kind of evidence a capability row resolves to. */
export type MastraCapabilityEvidenceKind =
  | "graph-workflow"
  | "deterministic-scenario";

/**
 * A deterministic conformance scenario for a capability that is a host
 * service, management/read surface, or intentionally unsupported behaviour.
 */
export interface MastraConformanceScenario {
  /** Stable scenario id. */
  id: string;
  /** The capability rows the scenario covers. */
  capabilities: string[];
  /** The evidence kind. */
  kind: MastraCapabilityEvidenceKind;
  /** The expected observable behaviour. */
  expectedBehavior: string;
  /** The stable graph error code when the capability fails closed. */
  expectedGraphCode?: string;
  /** Why the capability is scenario-only rather than a graph fixture. */
  reason: string;
}

/** Every deterministic conformance scenario, keyed by stable id. */
export const MASTRA_CONFORMANCE_SCENARIOS: readonly MastraConformanceScenario[] =
  [
    {
      id: "scenario-canonical-document-builder",
      capabilities: ["builders"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "The emitted canonical GraphWorkflowDocument round-trips through the serializer and compiles without executable functions.",
      reason:
        "The builder surface is authoring-time API, not a node behaviour; every fixture is its concrete output.",
    },
    {
      id: "scenario-code-mode-host-side",
      capabilities: ["codeModeConditions"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "A code-mode surface (code/map node, code condition, value template, expression binding) is evaluated host-side in the facade CodeSandboxEvaluator, and fails closed with GRAPH_CODE_SANDBOX_NOT_CONFIGURED when the host configures none.",
      reason:
        "Code is never evaluated inside the Mastra runtime; the backend delegates to the engine's isolate.",
    },
    {
      id: "scenario-edge-state-events",
      capabilities: ["edgeStateEvents"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "Edge values are routed by graph port identity and emitted as observable edge events.",
      reason:
        "Routing is exercised by every fixture; the dedicated assertion is the deterministic event recorder.",
    },
    {
      id: "scenario-suspend-resume",
      capabilities: ["suspendResume", "humanInTheLoop", "humanApproval"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "The HITL node suspends, then resumes with the validated payload and emits one approved/rejected branch.",
      reason:
        "Resume requires a host suspend-state reader; the focused HITL fixture covers the graph half and this scenario the resume half.",
    },
    {
      id: "scenario-pinning-fail-closed",
      capabilities: ["pinning"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "A pinning request fails closed with an explicit not-supported result; no value adapter is fabricated.",
      reason: "Mastra declares pinning NOT-SUPPORTED.",
    },
    {
      id: "scenario-error-boundary-partial",
      capabilities: ["errorBoundary"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "The error boundary catches the declared try body failure and reports the partial-support limitation.",
      reason:
        "Mastra declares errorBoundary PARTIAL; the basic registry carries the full reference fixture.",
    },
    {
      id: "scenario-runtime-engine-loading",
      capabilities: ["runtimeEngineLoading"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "Local boot loads zero @mastra modules; Mastra boot loads the Mastra registry only.",
      reason: "Cross-engine isolation is a boot-time assertion, not a workflow.",
    },
    {
      id: "scenario-dynamic-topology-fail-closed",
      capabilities: ["dynamicTopology"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "A changed document fingerprint is rejected rather than transparently recompiled.",
      reason: "Mastra declares dynamicTopology NOT-SUPPORTED.",
    },
    {
      id: "scenario-durable-execution",
      capabilities: ["durableExecution"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "A run survives a runtime restart through the host-declared durable storage domain.",
      reason: "Durability is a host storage contract; the default fixture suite uses deterministic fakes.",
    },
    {
      id: "scenario-ai-step-surfaces",
      capabilities: ["aiStepSurfaces"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "Node metadata exposes the projected read-only AI step surface without shared type changes.",
      reason: "The surface is projected catalogue metadata, not executable graph behaviour.",
    },
    {
      id: "scenario-observability",
      capabilities: ["engineObservability", "ourNodeObservabilityIsolation"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "Every node emits a decafNode-origin signal through the observability bridge, separated from engine-internal signals.",
      reason: "Observability is an event-record assertion over a run.",
    },
    {
      id: "scenario-layered-persistence",
      capabilities: ["layeredPersistence"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "Replays, cache, and pins route to their configured layers and a fingerprint change invalidates the cache.",
      reason: "Persistence routing is a host adapter contract.",
    },
    {
      id: "scenario-runs-snapshots-observables",
      capabilities: ["runsSnapshotsObservables"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "Runs expose snapshots and observables with terminal status and replayable events.",
      reason: "Run lifecycle is verified through the run/event recorder.",
    },
    {
      id: "scenario-workflow-management",
      capabilities: [
        "workflowList",
        "workflowLookup",
        "workflowCreate",
        "workflowUpdate",
        "workflowDelete",
        "workflowRegistryList",
        "workflowRegistryLookup",
        "workflowSerialize",
      ],
      kind: "deterministic-scenario",
      expectedBehavior:
        "Real addWorkflow/removeWorkflow/listWorkflows/getWorkflow operations drive the registered workflow catalogue.",
      reason: "Workflow management is a backend API surface, not a graph node.",
    },
    {
      id: "scenario-workflow-persist-fail-closed",
      capabilities: ["workflowPersist"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "Workflow persistence is reported NOT-SUPPORTED with a stable typed result.",
      expectedGraphCode: "GRAPH_MASTRA_PERSIST_NOT_SUPPORTED",
      reason:
        "Mastra declares workflowPersist NOT-SUPPORTED; only agent/tool-referenced steps persist natively.",
    },
    {
      id: "scenario-workflow-version",
      capabilities: ["workflowVersion"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "The wrapper tracks the canonical document fingerprint because Mastra has no native workflow version.",
      reason: "Workflow version is an extension point.",
    },
    {
      id: "scenario-metrics-read",
      capabilities: ["metricsRuns", "metricsScores", "metricsTraces"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "Read-only run/score/trace metrics resolve from the host-provided Mastra storage and fail closed when a domain is absent.",
      expectedGraphCode: "GRAPH_MASTRA_METRICS_UNAVAILABLE",
      reason: "Metrics are read surfaces over host storage.",
    },
    {
      id: "scenario-mcp-host-surface",
      capabilities: ["mcpServerTrigger"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "The MCP trigger fails closed without the host server factory and succeeds with the deterministic fake.",
      expectedGraphCode: "GRAPH_MASTRA_MCP_UNAVAILABLE",
      reason: "@mastra/mcp is host-supplied; the focused trigger fixture covers the graph half.",
    },
    {
      id: "scenario-schedule-trigger",
      capabilities: ["scheduleTrigger"],
      kind: "graph-workflow",
      expectedBehavior:
        "The engine-neutral schedule-to-code fixture compiles on the Mastra backend with its cron validated by mastra's validateCron and registered on the scheduled workflow.",
      reason:
        "Schedule triggers are engine-neutral core.trigger.schedule nodes; the basic fixture supplies the graph evidence while this scenario records the Mastra compile-time cron contract.",
    },
    {
      id: "scenario-step-per-node",
      capabilities: ["stepPerNode"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "Every document node compiles to its own Mastra step, including the native loop bodies and core.flow.break, and the step carries the {id, kind} decafNode stamp.",
      reason:
        "Step-per-node is a compiler invariant over the full catalogue; the focused control document exercises it directly.",
    },
    {
      id: "scenario-run-event-stream",
      capabilities: ["runEventStream"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "Run event envelopes stream over the shared in-process or Redis run bus and replay over SSE.",
      reason:
        "The run bus is a transport contract, not a single node; the run bus suites exercise the in-process and Redis paths.",
    },
    {
      id: "scenario-test-step",
      capabilities: ["testStep"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "Single-node and subgraph Test steps run the regular engine on an isolated synthetic document with injected upstream data, budgets and events, leaving the source document and pins unchanged.",
      reason:
        "Test steps are an authoring/execution surface over a synthetic document; the GraphTestStep contract and scope suites exercise them.",
    },
    {
      id: "scenario-credential-providers",
      capabilities: ["credentialProviders"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "Model and filesystem credential providers resolve natively while any other provider resolves through the host secret-service registry, and an unbound provider fails closed.",
      reason:
        "Credential providers are a host resolver registry; the resolver cannot be a single graph node, and an unbound provider is rejected rather than fabricated.",
    },
    {
      id: "scenario-cache-layer",
      capabilities: ["cache"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "The reusable @decaf-ts/integrations cache contract runs in memory offline and over an injected Mastra server cache in production, with JSON-safe config only; an unbound provider fails closed.",
      reason:
        "The cache service is a host adapter contract, and its Mastra driver fails closed without a bound cache.",
    },
    {
      id: "scenario-background-tasks",
      capabilities: ["backgroundTasks"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "Mastra background tasks project into TaskModel documents and back, and enqueue/cancel/restart/wait bridge to the bound manager; an unbound side fails closed.",
      reason:
        "Background tasks are a host manager adapter, not a graph node, and the unbound side is rejected.",
    },
    {
      id: "scenario-classifier-extension",
      capabilities: ["classifier"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "No standalone classifier node exists; a model-carrying processor or guardrail node resolves its decision model through the host model resolver, and an unresolved model fails closed.",
      reason:
        "The Mastra decision classifier is reached only through the existing processor/guardrail pipeline, whose model resolution is host-owned.",
    },
    {
      id: "scenario-relevance-extension",
      capabilities: ["relevance"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "Relevance ordering is served through host ports: the RAG rerank node delegates to the host reranker and the agent scorer node resolves a live scorer; an unresolved port fails closed.",
      reason:
        "@mastra/core/relevance is not wrapped directly; relevance is a host port on the rerank and scorer nodes.",
    },
    {
      id: "scenario-signals-fail-closed",
      capabilities: ["signals"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "Mastra agent signals are never exposed as a document surface; a signal-dependent request is not supported and fails closed instead of carrying a live agent into a document.",
      reason:
        "Mastra agent signals are live-Agent, thread-state constructs, not JSON-safe document surfaces; the engine emits its own execution signals.",
    },
    {
      id: "scenario-notifications-fail-closed",
      capabilities: ["notifications"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "Mastra's notification inbox is not supported as a graph surface; a notification-dependent request fails closed and decaf execution events, run bus, channels and HITL carry the evidence instead.",
      reason:
        "Mastra notifications are a server-level thread inbox bound to Mastra storage and live agent threads, which a decaf document cannot carry.",
    },
    {
      id: "scenario-workflow-run",
      capabilities: ["workflowRun"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "A compiled canonical document executes on the wired Mastra runtime and reports terminal status and node events.",
      reason:
        "Execution is the backend's core run contract; every executable fixture exercises it, and this scenario names the run surface explicitly.",
    },
    {
      id: "scenario-mastra-runtime",
      capabilities: ["mastraRuntime"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "The Mastra runtime root is wrapped by MastraGraphExecutionBackend and MastraWorkflowManager and loaded only through the runtime engine loader.",
      reason:
        "The runtime root is a boot/loader contract; the local boot loads zero @mastra modules and the Mastra boot loads the runtime.",
    },
    {
      id: "scenario-agent-authoring",
      capabilities: ["agentAuthoring", "agentHooks", "agentSkills"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "Agent authoring (model, tools, hooks, skills, memory, processors, scorers, sub-agents and workspace zones) is expressed through the core.agent.* family, MastraAgentBuilder and MastraAgentZones, and before/after tool hooks, delegation hooks, skills and skill selection are wrapped by their core.agent.* nodes.",
      reason:
        "The authoring surface spans many focused nodes and host builders; the per-kind fixtures exercise the nodes while this scenario records the builder/zone contract.",
    },
    {
      id: "scenario-workspace-runtime",
      capabilities: ["workspace"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "A GraphWorkspace model/service/repository/scope plus MastraWorkspaceService materializes a local filesystem/sandbox workspace at execution time; an unsupported provider fails closed.",
      reason:
        "Workspace materialization is a host service behind the core.agent.workspace node; unsupported providers are host extension points that are rejected.",
    },
    {
      id: "scenario-memory-semantics",
      capabilities: ["memorySemantics"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "A GraphMemoryConfig carries thread, working-memory and semantic-recall settings, and MastraMemory converts it to Mastra's Memory config and provider selection.",
      reason:
        "Memory semantics are a configuration/host contract consumed by the memory nodes, not a standalone node behaviour.",
    },
    {
      id: "scenario-a2a-client",
      capabilities: ["a2a"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "The A2A client protocol is wrapped by the reusable @decaf-ts/integrations a2a client/service and the core.agent.a2a node; an unbound or unreachable external agent fails closed, and external servers plus protocol-version negotiation stay host-owned.",
      reason:
        "Only the A2A client half is wrapped; external servers and protocol-version negotiation are host-owned and an unbound agent is rejected.",
    },
    {
      id: "scenario-browser-service",
      capabilities: ["browser"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "The reusable @decaf-ts/integrations BrowserService plus the core.io.browser node drive launch/navigate/snapshot/click/fill/tabs/cookies; an unbound provider or missing URL fails closed.",
      reason:
        "Browser automation is a host service behind the core.io.browser node; no page is fabricated when the provider or target is missing.",
    },
    {
      id: "scenario-datasets-read",
      capabilities: ["datasets"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "Read-only dataset, dataset-item and dataset-version models project over Mastra storage rows; a missing storage domain fails closed and write paths are not exposed.",
      reason:
        "Mastra owns datasets as the source of truth; only read projection is wrapped and unsupported writes fail closed.",
    },
    {
      id: "scenario-eval-runs-read",
      capabilities: ["evalRuns"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "MastraEvalModels and MastraEvalRunService expose read-only eval/experiment rows over host-bound Mastra storage; a missing domain fails closed and dataset mutation stays host-owned.",
      reason:
        "Eval runs are read-only projections over host storage; experiment authoring remains host-owned.",
    },
    {
      id: "scenario-schema-conversion",
      capabilities: ["schemaConversion", "typeSurface"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "MastraSchemaConverter and MastraModelSchemaConverter translate decaf model schemas to Mastra's schema surface, and the @mastra/core type declarations stay type-only and never leak live instances into a document.",
      reason:
        "Schema conversion and type reuse are compile-time surfaces; they produce JSON-safe schemas and carry no live runtime object.",
    },
    {
      id: "scenario-error-mapping",
      capabilities: ["errorMapping"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "Mastra error classes are mapped onto the decaf GraphError hierarchy at the wrapper boundary; an unmapped subtype still fails closed through the generic graph error.",
      reason:
        "Not every Mastra error subtype is surfaced individually; the boundary maps known types and rejects the rest.",
    },
    {
      id: "scenario-auth-integration",
      capabilities: ["authIntegration"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "Engine auth and @decaf-ts/integrations/nest Keycloak cover authentication; Mastra's own auth/ee surface is not wrapped and an unauthorized request fails closed.",
      reason:
        "Only decaf engine auth and Keycloak are wrapped; Mastra auth/ee stays host-owned and unauthorized calls are rejected.",
    },
    {
      id: "scenario-storage-domains",
      capabilities: ["storageDomains"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "The decaf adapter/repository layer wraps the workflow, replay, cache, pin and workspace domains; Mastra's auxiliary storage domains are reached only through host-bound storage, and a missing binding fails closed.",
      reason:
        "Auxiliary Mastra storage domains are host-bound and not projected as decaf models.",
    },
    {
      id: "scenario-predicate-dsl",
      capabilities: ["predicateDsl"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "Graph conditions are bridged through MastraConditionBridge and evaluateConditionSync; Mastra's general predicate DSL is not exposed and an unsupported predicate fails closed.",
      reason:
        "Only the graph condition subset is bridged; the general Mastra predicate DSL stays host-owned.",
    },
    {
      id: "scenario-processor-provider",
      capabilities: ["processorProvider"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "JSON-safe processor variants are wrapped by core.agent.inputProcessor/outputProcessor; an arbitrary Mastra processor provider is host-owned and a provider that cannot be projected fails closed.",
      reason:
        "Only JSON-safe processor variants are wrapped; arbitrary processor providers stay host-owned.",
    },
    {
      id: "scenario-tool-provider",
      capabilities: ["toolProvider"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "JSON-safe tool configuration is wrapped by MastraToolConfig and MastraToolBuilder; an arbitrary Mastra tool provider is host-owned and an unprojectable provider fails closed.",
      reason:
        "Only JSON-safe tool configuration is wrapped; arbitrary tool providers stay host-owned.",
    },
    {
      id: "scenario-telemetry",
      capabilities: ["telemetry"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "Engine observability feeds Mastra telemetry spans and the OUR-node exporter; Mastra's standalone telemetry entrypoint is not exposed and a missing exporter fails closed without fabricating spans.",
      reason:
        "Only the engine observability bridge is exposed; Mastra's standalone telemetry entrypoint stays host-owned.",
    },
    {
      id: "scenario-deployer-fail-closed",
      capabilities: ["deployer"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "Decaf deployment is outside the graph engine scope; a deploy request is not supported and fails closed, with no Mastra Deployer wrapper or node.",
      reason:
        "Decaf deployment is owned outside the graph engine; no Mastra Deployer surface is wrapped.",
    },
    {
      id: "scenario-harness-fail-closed",
      capabilities: ["harness"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "The Mastra harness is a host-level agent test/scaffolding surface and is not supported as a graph surface; a harness-dependent request fails closed and decaf uses its own test harness.",
      reason:
        "Mastra harness is host-level test scaffolding; no concrete workflow needs it.",
    },
    {
      id: "scenario-editor-fail-closed",
      capabilities: ["editor"],
      kind: "deterministic-scenario",
      expectedBehavior:
        "The Mastra editor/agent-builder UI is not part of the backend-only as-graph module; an editor request fails closed here and the graph editor lives in for-angular.",
      reason:
        "The editor is a frontend surface owned by for-angular, not the backend graph engine.",
    },
  ];

/**
 * The per-kind and composite fixture ids that evidence each capability row.
 * Rows with no entry here must be covered by a `MastraConformanceScenario`.
 */
export const MASTRA_CAPABILITY_FIXTURES: Record<string, readonly string[]> = {
  declarativeDocument: [
    "fixture-chat-agent",
    "fixture-mastra-parallel-fanout",
  ],
  nodeExecutorByKind: [
    "fixture-mastra-parallel-fanout",
    "fixture-mastra-agent-wiring",
  ],
  graphicalConditions: ["fixture-mastra-branch"],
  whileUntil: ["fixture-mastra-loop"],
  foreach: ["fixture-mastra-loop"],
  parallel: ["fixture-mastra-parallel-fanout"],
  parametersStateBindings: ["fixture-mastra-parallel-fanout"],
  agentLlmNode: ["fixture-mastra-agent", "fixture-mastra-agent-wiring"],
  embeddings: ["fixture-mastra-embedding", "fixture-mastra-agent-wiring"],
  vectorStores: ["fixture-mastra-vectorStore", "fixture-mastra-rag"],
  memoryStorage: ["fixture-mastra-memory", "fixture-mastra-agent-wiring"],
  processorVariants: [
    "fixture-mastra-inputProcessor",
    "fixture-mastra-outputProcessor",
  ],
  ragChains: [
    "fixture-mastra-chain-qa",
    "fixture-mastra-chain-basic",
    "fixture-mastra-chain-summarization",
    "fixture-mastra-rag",
  ],
  knowledgeBases: ["fixture-mastra-knowledge"],
  inputProcessors: [
    "fixture-mastra-inputProcessor",
    "fixture-mastra-agent-wiring",
  ],
  outputProcessors: [
    "fixture-mastra-outputProcessor",
    "fixture-mastra-agent-wiring",
  ],
  guardrails: ["fixture-mastra-guardrail", "fixture-mastra-agent-wiring"],
  humanInTheLoop: ["fixture-mastra-hitl", "fixture-mastra-hitl-resume"],
  scheduleTrigger: ["fixture-schedule-code"],
  channelTriggers: [
    "fixture-mastra-trigger-slack",
    "fixture-mastra-trigger-discord",
    "fixture-mastra-trigger-telegram",
    "fixture-mastra-trigger-teams",
    "fixture-mastra-triggers-responses",
  ],
  channelResponses: [
    "fixture-mastra-response-slack",
    "fixture-mastra-response-discord",
    "fixture-mastra-response-telegram",
    "fixture-mastra-response-teams",
    "fixture-mastra-triggers-responses",
  ],
  voice: ["fixture-mastra-voice"],
  agentToolBuilders: [
    "fixture-mastra-tool",
    "fixture-mastra-toolSelector",
    "fixture-mastra-skill",
    "fixture-mastra-scorer",
    "fixture-mastra-agent-wiring",
  ],
};

/**
 * One capability row of the coverage matrix, resolved for the Mastra fixture
 * set.
 */
export interface MastraCapabilityCoverageRow {
  /** The `MASTRA_FEATURE_CAPABILITIES` feature row this entry accounts for. */
  feature: string;
  /** The declared capability verdict for that row. */
  verdict: MastraFeatureVerdict;
  /** Fixture ids that exercise the row. */
  fixtureIds: readonly string[];
  /** Deterministic conformance scenario ids that evidence the row. */
  scenarioIds: readonly string[];
  /** Whether at least one fixture or scenario is linked to the row. */
  covered: boolean;
  /** Why the row has no linked evidence, when it is uncovered. */
  reason?: string;
}

/**
 * Builds the capability coverage matrix: one entry per capability row, with its
 * graph fixtures and/or deterministic scenario. A row with neither is reported
 * as uncovered.
 *
 * @returns The complete matrix, in `MASTRA_FEATURE_CAPABILITIES` order.
 */
export function buildMastraCapabilityCoverage(): MastraCapabilityCoverageRow[] {
  return MASTRA_FEATURE_CAPABILITIES.map((row) => {
    const fixtureIds = MASTRA_CAPABILITY_FIXTURES[row.feature] ?? [];
    const scenarioIds = MASTRA_CONFORMANCE_SCENARIOS.filter((scenario) =>
      scenario.capabilities.includes(row.feature)
    ).map((scenario) => scenario.id);
    return {
      feature: row.feature,
      verdict: row.verdict,
      fixtureIds,
      scenarioIds,
      covered: fixtureIds.length > 0 || scenarioIds.length > 0,
      ...(fixtureIds.length === 0 && scenarioIds.length === 0
        ? { reason: "No fixture or deterministic scenario linked to this row." }
        : {}),
    };
  });
}

/**
 * Lists capability rows with no linked fixture or deterministic scenario.
 *
 * @returns The uncovered feature names (empty when the matrix is complete).
 */
export function uncoveredMastraCapabilities(): string[] {
  return buildMastraCapabilityCoverage()
    .filter((row) => !row.covered)
    .map((row) => row.feature);
}
