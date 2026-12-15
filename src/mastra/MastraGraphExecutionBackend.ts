/**
 * @module as-graph/mastra/MastraGraphExecutionBackend
 * @summary `@mastra/core`-translated graph execution backend (SAA-196).
 * @description The Mastra analogue of the backend seam: translates the canonical
 * document into a Mastra workflow, runs it through the injected Mastra runtime,
 * bridges the run's `fullStream` onto the facade event sink, and enforces the
 * SAA-193 resume guard conditions for suspended runs. The backend registers
 * itself under the `mastra` flavour on construction and never probes remote
 * engines. Boot configuration comes from the accumulated mastra environment
 * (SAA-836 S1, see {@link MastraEnvironment}): the lane must be enabled
 * (`MASTRA__ENGINE__ENABLED`, else `initialize` fails closed with
 * `GRAPH_MASTRA_ENGINE_DISABLED`) and the default run-level terminal timeout is
 * environment-derived (`MASTRA__ENGINE__TERMINAL_TIMEOUT_MS`) unless the host
 * config sets its own. A host-declared `MastraBackendConfig.storage` is wired
 * explicitly and verified durable (SAA-926 §6.2, see
 * {@link wireMastraStorage}), and run handles for resume are recovered through
 * the storage-backed fallback when the runtime exposes no `getRun`
 * (SAA-926 §6.3, see {@link recoverMastraRunHandle}).
 */
import type { Context, MaybeContextualArg } from "@decaf-ts/core";
import { RequestContext } from "@mastra/core/request-context";
import { Logging } from "@decaf-ts/logging";
import { NotFoundError } from "@decaf-ts/db-decorators";
import type { GraphWorkflowDocument } from "../shared/graph/document/GraphWorkflowDocument";
import { GraphExecutionEventType, GraphExecutionStatus } from "../shared/graph/constants";
import { graphObservabilityEnabled } from "../shared/graph/execution";
import type {
  GraphBackendExecutionRequest,
  GraphBackendWorkflowSummary,
  GraphExecutionBackend,
  GraphFrameAwareEventSink,
} from "../engine/execution/GraphExecutionBackend";
import { GraphExecutionBackendRegistry } from "../engine/execution/GraphExecutionBackendRegistry";
import { canAccessGraphResource } from "../engine/runs/ownership";
import { graphWorkflowOwnerOf } from "../engine/services/GraphWorkflowService";
import type {
  GraphExecutionResult,
  GraphExecutionValues,
  GraphNodeExecutionResult,
  GraphRunId,
} from "../engine/types";
import { GraphExecutionError } from "../engine/errors/GraphExecutionError";
import type { GraphExecutionFrame } from "../engine/execution/GraphExecutionFrame";
import type { GraphExecutionPlan } from "../engine/planning/GraphExecutionPlan";
import type { GraphExecutionPlanNode } from "../engine/planning/GraphExecutionPlanNode";
import type { GraphNodeInstance } from "../shared/graph/document/GraphNodeInstance";
import {
  createGraphValueRepository,
  type GraphValueRepository,
} from "../engine/store/GraphValueRepository";
import { GraphPinningService } from "../engine/pinning/GraphPinningService";
import { GraphPinningPolicy } from "../engine/pinning/GraphPinningPolicy";
import { GraphPinningDependencyResolver } from "../engine/pinning/GraphPinningDependencyResolver";
import {
  dehydrateGraphBinaries,
  type GraphBinaryStore,
} from "../engine/binary/GraphBinaryStore";
import { graphRunDocumentFingerprint } from "../engine/runs/GraphRunFingerprint";
import { buildGraphExecutionResult } from "../engine/execution/GraphExecutionResult";
import type { GraphNodeExecutor } from "../engine/execution/GraphNodeExecutor";
import {
  defineGraphNode,
  type GraphNodeRegistration,
} from "../engine/catalog/GraphNodeRegistration";
import { graphNodeConfig } from "../node/base";
import { MASTRA_NODE_CLASSES_BY_KIND } from "./nodes/classes";
import { MASTRA_NODE_MANIFESTS_BY_KIND } from "./nodes/manifests";
import { MastraWorkflowCompiler } from "./MastraWorkflowCompiler";
import {
  configureMastraRunConcurrency,
  releaseMastraRunConcurrency,
} from "./MastraRunConcurrencyLimiter";
import { MastraWorkflowManager } from "./MastraWorkflowManager";
import { MastraEventBridge } from "./MastraEventBridge";
import { recoverMastraRunHandle } from "./MastraRunRecovery";
import {
  wireMastraStorage,
  type MastraStorageWiringStatus,
} from "./MastraStorageWiring";
import { assertMastraResumeAllowed } from "./MastraResumeGuard";
import { assertMastraResumeSchemaSafe } from "./MastraSchemaConverter";
import {
  resolveMastraCapabilities,
  type MastraBackendCapabilities,
} from "./MastraCapabilities";
import { createMastraAgentRuntimeFromConfig } from "./MastraAgentStepHandler";
import {
  GRAPH_MASTRA_ENGINE_DISABLED,
  MastraEnvironment,
} from "./MastraEnvironment";
import type { GraphExecutionEngine } from "../engine/execution/GraphExecutionEngine";
import { createMastraNodeStepHandlers } from "./nodes";
import {
  MASTRA_UNSUPPORTED_NODE_KINDS,
  createMastraEngineNeutralStepHandlers,
  evaluateMastraCodeCondition,
} from "./MastraEngineNeutralStepHandlers";
import {
  MASTRA_OBSERVABILITY_SELECTION_KEY,
  wireMastraObservability,
  type MastraObservabilityHandle,
} from "./MastraObservability";
import {
  createMastraPersistence,
  jsonSafeProjection,
  type MastraPersistence,
} from "./MastraPersistence";
import { MastraMetricsGateway } from "./MastraMetricsGateway";
import {
  GRAPH_MASTRA_AGENT_UNAVAILABLE,
  GRAPH_MASTRA_EXECUTE_ABORTED,
  GRAPH_MASTRA_EXECUTE_TIMEOUT,
  GRAPH_MASTRA_UNSUPPORTED_KIND,
  MASTRA_BACKEND_FLAVOUR,
  type MastraBackendConfig,
  type MastraNodeStepHandler,
  type MastraResumeAudit,
  type MastraResumeRequest,
  type MastraSuspendStateReader,
} from "./types";

const DEFAULT_MAX_RESUME_BYTES = 64 * 1024;

/** The shape of a Mastra run's stream handle this backend relies on. */
interface MastraRunStreamLike {
  fullStream?: AsyncIterable<Record<string, unknown>>;
  result?: Promise<unknown>;
  /** The run's raw terminal status (`success`/`failed`/`canceled`/...), when exposed. */
  status?: string;
}

interface MastraRunLike {
  stream(options?: unknown): Promise<MastraRunStreamLike>;
  resume?(options?: unknown): Promise<unknown>;
  getResult?(): Promise<unknown>;
}

interface MastraWorkflowLike {
  createRun(options?: unknown): Promise<MastraRunLike>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

/**
 * Maps a Mastra run's finish status (from the resolved run result
 * `{ status }` or the stream's raw `status`) onto a canonical
 * GraphExecutionStatus. A tripwire guardrail abort and an explicit failure both
 * map to FAILED.
 *
 * @param {unknown} value - The run result object (with a `status` string) or a
 * raw status string.
 * @returns {GraphExecutionStatus | undefined} The canonical status, or
 * `undefined` for an unrecognised status so the caller keeps its prior
 * disposition. A suspended/paused run maps to the non-terminal
 * {@link GraphExecutionStatus.SUSPENDED}.
 */
function mastraRunTerminalStatus(
  value: unknown
): GraphExecutionStatus | undefined {
  const raw =
    typeof value === "string"
      ? value
      : isRecord(value) && typeof value["status"] === "string"
        ? (value["status"] as string)
        : undefined;
  switch (raw) {
    case "success":
    case "succeeded":
      return GraphExecutionStatus.SUCCEEDED;
    case "failed":
    case "tripwire":
      return GraphExecutionStatus.FAILED;
    case "canceled":
    case "cancelled":
      return GraphExecutionStatus.CANCELLED;
    case "suspended":
    case "paused":
      return GraphExecutionStatus.SUSPENDED;
    default:
      return undefined;
  }
}

/**
 * A translated-workflow catalogue entry. Records the canonical document together
 * with the authenticated owner that executed it (C23): the catalogue serves an
 * entry only to the owner that produced it, never to a foreign authenticated
 * caller. An entry with no recorded owner (an owner-less/standalone run) stays
 * visible to every caller, matching the service-layer
 * {@link canAccessGraphResource} owner-less visibility rule.
 */
interface MastraCatalogueEntry {
  /** The canonical workflow document received at `execute()` time. */
  document: GraphWorkflowDocument;
  /** Authenticated owner resolved at `execute()` time; absent when owner-less. */
  owner?: string;
}

/**
 * The run-scoped pinning state a compiled Mastra step consults at execution
 * time. A step is compiled once per document revision but runs many times; the
 * pinning context is keyed by run id and supplies that run's plan, pin store,
 * and captured node inputs/results so the shared decaf {@link GraphPinningService}
 * can fingerprint and reuse pinned values exactly as the local lane does.
 */
interface MastraPinningRunContext {
  /** The base run id the context belongs to. */
  runId: string;
  /** Canonical workflow id the run executes. */
  workflowId: string;
  /** Canonical document the run executes. */
  document: GraphWorkflowDocument;
  /** The run's resolved execution plan. */
  plan: GraphExecutionPlan;
  /** Plan nodes keyed by id. */
  planNodeById: Map<string, GraphExecutionPlanNode>;
  /** Shared decaf pinning service over the routed pin store. */
  service: GraphPinningService;
  /** Pinning policy reading each plan node's metadata. */
  policy: GraphPinningPolicy;
  /** Whether this run reuses pinned values. */
  usePinnedValues: boolean;
  /**
   * Whether this run is an isolated Test step (SAA-2595). A Test step is a
   * debug-only execution: it never auto-pins its outputs, so it cannot mutate
   * the source workflow's durable pin state.
   */
  testStep?: boolean;
  /** Optional namespace partition for pin keys. */
  namespace?: string;
  /** Frame-bound event sink the backend reports transitions to. */
  sink: GraphFrameAwareEventSink;
  /** The run frame recording node results. */
  frame: GraphExecutionFrame;
  /** Effective inputs captured per node as its step runs. */
  inputsByNode: Map<string, GraphExecutionValues>;
  /** Outputs captured per node as its step runs. */
  outputsByNode: Map<string, GraphExecutionValues>;
  /** Ids of nodes served from a pin during this run. */
  pinnedNodeIds: Set<string>;
  /** Binary store holding pinned binary values, when externalised. */
  binaryStore?: GraphBinaryStore;
  /** The top-level run id owning the run's binaries. */
  binaryRunId: string;
}

/** Minimal structural shape of a compiled Mastra step this backend wraps. */
interface MastraStepLike {
  execute?: (args: Record<string, unknown>) => unknown;
  [key: string]: unknown;
}

/**
 * Structural check for a Decaf execution {@link Context} inside a
 * {@link MaybeContextualArg} argument list. Mirrors `@decaf-ts/core`'s own
 * `isContextLike` realm-safe duck-typing (multiple linked core builds defeat
 * `instanceof`).
 *
 * @param value - A candidate argument.
 * @returns `true` when the value is a Decaf execution context.
 */
function isMastraContextLike(value: unknown): value is Context {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.get === "function" &&
    typeof candidate.accumulate === "function" &&
    typeof candidate.override === "function" &&
    typeof candidate.toOverrides === "function" &&
    candidate.cache !== undefined
  );
}

/**
 * Resolves the caller owner from the forwarded contextual arguments (C23). The
 * catalogue methods receive the same `...args` the facade forwards to every
 * backend; the trailing context, when present, carries the authenticated principal
 * the service layer resolves with {@link graphWorkflowOwnerOf}.
 *
 * @param args - The forwarded contextual arguments.
 * @returns The caller owner, or `undefined` for owner-less callers.
 */
function mastraCallerOwnerOf(args: readonly unknown[]): string | undefined {
  for (let index = args.length - 1; index >= 0; index -= 1) {
    const candidate = args[index];
    if (isMastraContextLike(candidate)) {
      return graphWorkflowOwnerOf(candidate);
    }
  }
  return undefined;
}

// Guarantees a unique adapter alias per metrics gateway construction: the Decaf
// adapter registry rejects duplicate aliases, and a backend rebind builds a new
// gateway over a new runtime.
let MASTRA_METRICS_ADAPTER_SEQUENCE = 0;

/**
 * `@mastra/core`-translated execution backend (SAA-196). Translates the
 * canonical document into a Mastra workflow, runs it through the injected Mastra
 * runtime, bridges Mastra's `fullStream` onto the facade event sink, and enforces
 * the SAA-193 resume guard conditions. Code-mode surfaces are evaluated
 * host-side in the facade's code sandbox (`codeMode` is `hostSide`).
 */
export class MastraGraphExecutionBackend
  implements GraphExecutionBackend<MastraBackendConfig>
{
  /** Translated backend: never executes in-process. */
  readonly local = false;

  /**
   * Code-mode surfaces are evaluated host-side, in the facade's
   * `CodeSandboxEvaluator`; nothing is evaluated inside the Mastra runtime.
   * The facade gate fails a code-mode document closed when no sandbox is
   * configured.
   */
  readonly codeMode = "hostSide" as const;

  private compiler = new MastraWorkflowCompiler();
  private readonly documents = new Map<string, MastraCatalogueEntry>();
  private readonly runWorkflows = new Map<GraphRunId, string>();
  private runtime?: unknown;
  private managementManager?: MastraWorkflowManager;
  private suspendStateReader?: MastraSuspendStateReader;
  private observability?: MastraObservabilityHandle;
  private maxResumeBytes = DEFAULT_MAX_RESUME_BYTES;
  private terminalTimeoutMs = MastraEnvironment.mastra.engine.terminalTimeoutMs;
  private initialized = false;
  private _config?: MastraBackendConfig;
  private _storageStatus?: MastraStorageWiringStatus;
  private persistenceInstance?: MastraPersistence;
  private persistenceOwned = false;
  private persistenceBroken = false;
  private readonly pinRuns = new Map<string, MastraPinningRunContext>();
  private logger = Logging.for("MastraGraphExecutionBackend");

  constructor() {
    GraphExecutionBackendRegistry.register(MASTRA_BACKEND_FLAVOUR, this);
  }

  /**
   * Initializes the backend from the host configuration (SAA-836 S1: the
   * engine boots from Environment config only). Fails closed with
   * {@link GRAPH_MASTRA_ENGINE_DISABLED} when the mastra lane is disabled in
   * the environment (`MASTRA__ENGINE__ENABLED=false`). The run-level terminal
   * timeout defaults to the environment-derived
   * `MASTRA__ENGINE__TERMINAL_TIMEOUT_MS` unless the host config sets its own
   * positive value. The `core.agent` step handler is registered from an
   * explicit {@link MastraBackendConfig.agentRuntime}, else from the agent
   * map/factory — with the host decaf-model registry
   * {@link MastraBackendConfig.resolveStructuredOutputModel} passed through so
   * structured-output definitions referencing a model name convert through
   * `@decaf-ts/as-zod`; when none is supplied the kind is left to fail closed,
   * never to a fabricated echo.
   *
   * When the host declares `MastraBackendConfig.storage` (SAA-926 §6.2), it is
   * wired onto the runtime through {@link wireMastraStorage} before any step
   * handler registration; the wiring fails closed on an unwired runtime or a
   * non-durable workflows domain, and the resolved outcome is exposed via
   * {@link MastraGraphExecutionBackend.storageStatus}.
   *
   * @param config - The host-injected backend configuration.
   * @throws {GraphExecutionError} when the mastra lane is disabled by the
   *   environment, when the declared storage cannot be wired
   *   ({@link GRAPH_MASTRA_STORAGE_UNWIRED}), or when the wired storage does
   *   not resolve a durable workflows domain
   *   ({@link GRAPH_MASTRA_STORAGE_DOMAIN_INMEMORY}).
   */
  async initialize(config: MastraBackendConfig): Promise<void> {
    // SAA-836 S1: the engine boots from Environment config only, and fails
    // closed when the mastra lane is disabled (`MASTRA__ENGINE__ENABLED=false`).
    if (!MastraEnvironment.mastra.engine.enabled) {
      throw new GraphExecutionError(
        "The mastra engine lane is disabled by the environment (MASTRA__ENGINE__ENABLED=false)",
        GRAPH_MASTRA_ENGINE_DISABLED
      );
    }
    this._config = config;
    this.runtime = config.mastra;
    // Re-initializing rewires the runtime/compiler, so a previously cached
    // management surface must not survive the rebind (C7).
    this.managementManager = undefined;
    this.suspendStateReader = config.suspendStateReader;
    this.metricsGateway = undefined;
    // SAA-926 §6.2: `MastraBackendConfig.storage` was declared but never read,
    // so a host declaring durable storage silently persisted in-memory. Wire the
    // declared storage onto the runtime and fail closed when the runtime cannot
    // accept it or the resolved workflows domain is not durable.
    this._storageStatus = undefined;
    if (config.storage !== undefined) {
      this._storageStatus = await wireMastraStorage(this.runtime, config.storage);
    }
    if (typeof config.maxResumeBytes === "number" && config.maxResumeBytes > 0) {
      this.maxResumeBytes = config.maxResumeBytes;
    }
    this.terminalTimeoutMs =
      typeof config.terminalTimeoutMs === "number" &&
      config.terminalTimeoutMs > 0
        ? config.terminalTimeoutMs
        // SAA-836 S1: the engine boots from Environment config only — the
        // default terminal timeout comes from the accumulated mastra
        // environment (`MASTRA__ENGINE__TERMINAL_TIMEOUT_MS`), not a constant.
        : MastraEnvironment.mastra.engine.terminalTimeoutMs;
    const agentRuntime =
      config.agentRuntime ??
      (config.agents ||
        config.createAgent ||
        config.memories ||
        config.createMemory ||
        config.memoryStorageBindings ||
        config.memoryVectorStore ||
        config.memoryEmbedder !== undefined
        ? createMastraAgentRuntimeFromConfig({
            agents: config.agents,
            createAgent: config.createAgent,
            memories: config.memories,
            createMemory: config.createMemory,
            ...(config.memoryStorageBindings
              ? { memoryStorageBindings: config.memoryStorageBindings }
              : {}),
            ...(config.memoryVectorStore
              ? { memoryVectorStore: config.memoryVectorStore }
              : {}),
            ...(config.memoryEmbedder !== undefined
              ? { memoryEmbedder: config.memoryEmbedder }
              : {}),
          })
        : undefined);
    const hostStepHandlers: MastraNodeStepHandler[] = Array.isArray(
      config.stepHandlers
    )
      ? config.stepHandlers
      : [];
    const registeredStepHandlers = createMastraNodeStepHandlers({
        agent: {
          ...(agentRuntime ? { runtime: agentRuntime } : {}),
          ...(config.resolveProcessorModel
            ? { resolveProcessorModel: config.resolveProcessorModel }
            : {}),
          ...(config.resolveStructuredOutputModel
            ? { resolveModel: config.resolveStructuredOutputModel }
            : {}),
        },
        mcp: {
          ...(config.createMcpServer
            ? { createMcpServer: config.createMcpServer }
            : {}),
        },
        channelTrigger: {
          ...(config.resolveChannelAdapter
            ? { resolveChannelAdapter: config.resolveChannelAdapter }
            : {}),
        },
        channelResponse: {
          ...(config.sendChannelResponse
            ? { sendChannelResponse: config.sendChannelResponse }
            : {}),
        },
        voice: {
          ...(config.resolveVoice ? { resolveVoice: config.resolveVoice } : {}),
        },
        rag: {
          ...(config.embedText ? { embedText: config.embedText } : {}),
          ...(config.generateText
            ? { generateText: config.generateText }
            : {}),
          ...(config.rerankDocuments
            ? { rerankDocuments: config.rerankDocuments }
            : {}),
          ...(config.runSandboxedCode
            ? { runSandboxedCode: config.runSandboxedCode }
            : {}),
          ...(config.embedding ? { embedding: config.embedding } : {}),
          ...(config.vectorStoreBindings
            ? { vectorStoreBindings: config.vectorStoreBindings }
            : {}),
          ...(config.vectorStoreDrivers
            ? { vectorStoreDrivers: config.vectorStoreDrivers }
            : {}),
          ...(config.resolveVectorStore
            ? { resolveVectorStore: config.resolveVectorStore }
            : {}),
        },
      });
    // The registry is the source of truth: host-supplied handlers may extend or
    // override the registered set, but every Mastra-owned kind keeps its step.
    // A missing host service (for example no agent runtime) fails closed at
    // execution with its stable typed error instead of disappearing from the
    // compiled workflow.
    // Engine-neutral kinds (data, IO, storage, comms, devops, triggers,
    // utility) run their own node class through the shared executor. They are
    // registered first so a host handler for the same kind still wins.
    const engineNeutralStepHandlers = createMastraEngineNeutralStepHandlers({
      engine: (config as { engine?: GraphExecutionEngine }).engine,
    });
    const stepHandlers: MastraNodeStepHandler[] = [
      ...engineNeutralStepHandlers,
      ...hostStepHandlers,
      ...registeredStepHandlers,
    ];
    const facade = (config as { engine?: GraphExecutionEngine }).engine;
    // Pinning is a decaf layer over Mastra: every compiled node step is wrapped
    // so the run-scoped pin context can serve a pinned output without invoking
    // the node, and can capture the inputs/results the shared pinning service
    // fingerprints. The compiler stays pinning-agnostic; the backend owns the
    // policy and the routed pin store.
    this.compiler = new MastraWorkflowCompiler({
      stepHandlers: stepHandlers.map((handler) =>
        this.pinAwareStepHandler(handler)
      ),
      evaluateCodeCondition: async (condition, input, nodeId) =>
        evaluateMastraCodeCondition(facade, condition, input, nodeId),
    });
    // SAA-836 O1: wire the mastra engine's observability layer onto the real
    // runtime — langfuse as the default and always-present export target plus
    // the OUR-node isolation exporter. Fails closed on credentials (gate C)
    // when the observability lane is enabled on a mastra-native runtime;
    // duck-typed runtimes without a mastra `registerExporter` surface (test
    // doubles) are skipped so the general engine keeps booting them unchanged.
    this.observability = await wireMastraObservability(this.runtime);
    this.initialized = true;
  }

  /**
   * Engine-neutral kinds the Mastra engine cannot run; the facade drops them
   * from this engine's catalogue.
   */
  unsupportedNodeKinds(): readonly string[] {
    return MASTRA_UNSUPPORTED_NODE_KINDS;
  }

  /**
   * Catalogue registrations for every Mastra-owned node kind (SAA-1545 §2.1).
   * The facade registers these before doc validation so a Mastra workflow's
   * kinds resolve against the Mastra catalogue without the general catalogue
   * importing the Mastra node surface. Execution itself goes through the Mastra
   * compiler and node-class step adapter, not this catalogue executor.
   *
   * @returns One registration per Mastra-owned kind.
   */
  nodeRegistrations(): readonly GraphNodeRegistration[] {
    const registrations: GraphNodeRegistration[] = [];
    for (const [kind, manifest] of Object.entries(
      MASTRA_NODE_MANIFESTS_BY_KIND
    )) {
      const nodeClass = MASTRA_NODE_CLASSES_BY_KIND[kind];
      if (!nodeClass) continue;
      const executor: GraphNodeExecutor = {
        execute: (request, context) =>
          nodeClass
            .instantiate(graphNodeConfig(context.node))
            .execute(request, context),
      };
      registrations.push(defineGraphNode({ manifest, executor }));
    }
    return registrations;
  }

  get capabilities(): MastraBackendCapabilities {
    return resolveMastraCapabilities();
  }

  /**
   * The workflow-management surface over the wired real `@mastra/core` runtime
   * (SAA-346). The manager translates canonical documents through the same
   * compiler the backend executes with, so a created/updated workflow is the one
   * `execute` runs. Every operation fails closed when the wired runtime exposes
   * no real Mastra method.
   */
  get management(): MastraWorkflowManager {
    // Cache the manager per backend (C7): revisions recorded at `create` must
    // survive the next `management` access, otherwise `get`/`serialize` silently
    // drop the wrapper-tracked revision.
    if (!this.managementManager) {
      this.managementManager = new MastraWorkflowManager({
        runtime: this.runtime,
        compiler: this.compiler,
      });
    }
    return this.managementManager;
  }

  /**
   * The owner-scoped metrics gateway over the wired runtime's real mastra
   * storage (SAA-836 S2): read-only agent run/score/trace metrics served
   * through the dedicated decaf adapter/statement/paginator, with C23
   * foreign-owner deny resolved against the same catalogue ownership map the
   * workflow lookups use. Storage resolution itself fails closed inside the
   * gateway when the runtime exposes no storage or the queried domain is absent.
   */
  get metrics(): MastraMetricsGateway {
    // Cache per backend (C7): `initialize` rewires the runtime, so a gateway
    // bound to a previous runtime must not survive the rebind.
    if (!this.metricsGateway) {
      this.metricsGateway = new MastraMetricsGateway({
        mastra: this.runtime,
        ownership: {
          resolveWorkflow: (workflowId) => {
            const entry = this.documents.get(workflowId);
            if (!entry) return undefined;
            return { known: true, ...(entry.owner ? { owner: entry.owner } : {}) };
          },
        },
        alias: `mastra-metrics-${++MASTRA_METRICS_ADAPTER_SEQUENCE}`,
      });
    }
    return this.metricsGateway;
  }

  private metricsGateway?: MastraMetricsGateway;

  /**
   * Lists the translated workflows visible to the requesting caller (C23). The
   * catalogue is ownership-filtered with the same
   * {@link canAccessGraphResource} predicate the service layer uses: a document
   * executed by a named owner is visible only to that owner, an owner-less
   * document stays visible to every caller, and an anonymous caller sees only
   * owner-less documents. The caller owner is resolved from the forwarded
   * contextual arguments; a missing context denies foreign-owner rows.
   *
   * @param args - Optional decaf contextual arguments carrying the caller principal.
   * @returns Workflow summaries visible to the caller.
   */
  async listWorkflows(
    ...args: MaybeContextualArg<Context>
  ): Promise<GraphBackendWorkflowSummary[]> {
    const callerOwner = mastraCallerOwnerOf(args);
    return [...this.documents.values()]
      .filter((entry) =>
        canAccessGraphResource({ owner: entry.owner }, callerOwner)
      )
      .map((entry) => ({
        id: entry.document.id,
        ...(entry.document.name ? { name: entry.document.name } : {}),
      }));
  }

  /**
   * Reads a single translated workflow document, enforcing the C23 ownership
   * predicate. An unknown id and a foreign-owner id both fail closed: an unknown
   * id keeps the backend's existing translated-catalogue error, and a foreign-owner
   * id is denied with a constant `NotFoundError` that maps to `404` and never
   * carries `GraphExecutionError.details`, so a foreign caller cannot read
   * another owner's canonical document.
   *
   * @param workflowId - The canonical workflow id to read.
   * @param args - Optional decaf contextual arguments carrying the caller principal.
   * @returns The canonical workflow document.
   * @throws {GraphExecutionError} when no translated workflow exists for the id.
   * @throws {NotFoundError} when the workflow is owned by another user.
   */
  async getWorkflow(
    workflowId: string,
    ...args: MaybeContextualArg<Context>
  ): Promise<GraphWorkflowDocument> {
    const callerOwner = mastraCallerOwnerOf(args);
    const entry = this.documents.get(workflowId);
    if (!entry) {
      throw new GraphExecutionError(
        `Mastra backend has no translated workflow '${workflowId}'`,
        GRAPH_MASTRA_UNSUPPORTED_KIND,
        { workflowId }
      );
    }
    if (!canAccessGraphResource({ owner: entry.owner }, callerOwner)) {
      throw new NotFoundError(
        `No graph workflow found for workflowId '${workflowId}'`
      );
    }
    return entry.document;
  }

  /**
   * Seeds canonical workflow documents into the translated-workflow catalogue so
   * they are served by {@link listWorkflows}/{@link getWorkflow} exactly like a
   * document recorded by {@link execute}. Seeded entries are owner-less, so the
   * C23 filter keeps them visible to every caller (the owner-less visibility
   * rule). Fails closed when the backend has not been initialized.
   *
   * @param documents - The canonical documents to register.
   * @returns The seeded workflow summaries.
   * @throws {GraphExecutionError} when the backend is not initialized.
   */
  async seedWorkflows(
    documents: readonly GraphWorkflowDocument[]
  ): Promise<GraphBackendWorkflowSummary[]> {
    if (!this.initialized) {
      throw new GraphExecutionError(
        "MastraGraphExecutionBackend must be initialized before seeding workflows",
        GRAPH_MASTRA_UNSUPPORTED_KIND
      );
    }
    const summaries: GraphBackendWorkflowSummary[] = [];
    for (const document of documents) {
      this.documents.set(document.id, { document });
      summaries.push({
        id: document.id,
        ...(document.name ? { name: document.name } : {}),
      });
    }
    return summaries;
  }

  /**
   * Executes a canonical workflow through the compiled Mastra workflow.
   *
   * @summary Compiles the request's document with the planner's layers, runs it
   * under the run-scoped concurrency ceiling, and bridges its events.
   * @description The request's execution plan is handed to
   * {@link MastraWorkflowCompiler.compile}, so the planner's dependency layers
   * are authoritative and the compiler falls back to the shared topology only
   * when no plan is available. The run's effective `concurrency` option installs
   * a run-scoped gate through {@link configureMastraRunConcurrency}; every
   * translated step acquires a slot through {@link withMastraRunConcurrency},
   * and the gate is always released in the terminal `finally`. The returned
   * status comes from the event bridge's terminal workflow event, falling back
   * to the run result or stream status when the stream was not observed.
   *
   * Per-run selectors on the effective options are applied here: when
   * `observability` is defined, its decision is evaluated deterministically by
   * run id via {@link graphObservabilityEnabled} and passed to the run's Mastra
   * `RequestContext` under {@link MASTRA_OBSERVABILITY_SELECTION_KEY};
   * `replay: false` skips replay snapshot recording; `cacheLedger: false`
   * skips cache ledger recording; and `pinning: false` skips building the pin
   * context (no pin reads or writes). Undefined selectors preserve the
   * existing behaviour.
   * @param {GraphBackendExecutionRequest} request - The resolved document, plan,
   * inputs, effective options, and frame-bound event sink.
   * @param {...MaybeContextualArg<Context>} args - Forwarded contextual arguments
   * used to resolve the authenticated caller owner.
   * @returns {Promise<GraphExecutionResult>} The terminal run result built from
   * the frame, document inputs, final status, and document fingerprint.
   * @throws {GraphExecutionError} when the sink is not frame-bound, the
   * workflow has no `createRun` surface, or compilation fails closed on an
   * unsupported topology or node kind.
   */
  async execute(
    request: GraphBackendExecutionRequest,
    ...args: MaybeContextualArg<Context>
  ): Promise<GraphExecutionResult> {
    const sink = request.events as GraphFrameAwareEventSink;
    const frame = sink.frame;
    if (!frame) {
      throw new GraphExecutionError(
        "MastraGraphExecutionBackend requires the frame-bound event sink created by GraphExecutionEngine",
        GRAPH_MASTRA_UNSUPPORTED_KIND,
        { workflowId: request.document.id }
      );
    }
    const runId = frame.runId;
    const owner = this.callerOwnerOf(request, args);
    this.documents.set(request.document.id, {
      document: request.document,
      ...(owner ? { owner } : {}),
    });
    this.runWorkflows.set(runId, request.document.id);

    // Pinning is a decaf layer over Mastra: the run-scoped context points the
    // compiled steps at the routed pin store and the planner's plan. When the
    // persistence layer cannot resolve, pinning falls back to the engine's
    // value adapter (the store the engine's pin/unpin entrypoints use).
    const engine = (this._config as { engine?: GraphExecutionEngine } | undefined)
      ?.engine;
    const valueStore = frame.valueStore as
      | { getAdapter?: () => Parameters<typeof createGraphValueRepository>[0] }
      | undefined;
    const frameAdapter =
      typeof valueStore?.getAdapter === "function"
        ? valueStore.getAdapter()
        : undefined;
    const pinStore =
      (await this.pinningStore().catch(() => undefined)) ??
      (frameAdapter ? createGraphValueRepository(frameAdapter) : undefined);
    const pinMetadata = request.options?.metadata as
      | Record<string, unknown>
      | undefined;
    // A plan-less execute is legitimate (e.g. MastraStepPerNode derives the
    // plan internally); pinning is a plan-driven layer, so it is only built when
    // the caller supplied a plan. The run still executes and no pinning state is
    // recorded, matching the pre-P1-03 behaviour for plan-less callers.
    const plan = request.plan as GraphExecutionPlan | undefined;
    const pinningContext: MastraPinningRunContext | undefined =
      pinStore && plan && request.options?.pinning !== false
        ? {
          runId,
          workflowId: request.document.id,
          document: request.document,
          plan,
          planNodeById: new Map(plan.nodes.map((node) => [node.id, node])),
          service: new GraphPinningService(
            pinStore,
            new GraphPinningPolicy(),
            new GraphPinningDependencyResolver(),
            engine?.binaryStore
          ),
          policy: new GraphPinningPolicy(),
          usePinnedValues: request.options?.usePinnedValues === true,
          ...(pinMetadata?.["testStep"] === true ? { testStep: true } : {}),
          ...(typeof pinMetadata?.["namespace"] === "string"
            ? { namespace: pinMetadata["namespace"] as string }
            : {}),
          sink,
          frame,
          inputsByNode: new Map(),
          outputsByNode: new Map(),
          pinnedNodeIds: new Set(),
          ...(engine?.binaryStore ? { binaryStore: engine.binaryStore } : {}),
          binaryRunId: engine?.binaryRunIdOf(runId) ?? runId,
        }
      : undefined;
    if (pinningContext) this.pinRuns.set(runId, pinningContext);

    const compiled = this.compiler.compile(request.document, {
      plan: request.plan,
    });
    // SAA-836 O1: record the cache ledger entry and atomically invalidate
    // stale entries for this document (gate A: recompilation only on
    // document change). Never fails the run.
    if (request.options?.cacheLedger !== false) {
      await this.recordCacheLedger(compiled, request.document.id);
    }

    // SAA-836 O1: bind the compiled workflow to the wired runtime before the
    // run starts, so the run executes under the mastra engine's own
    // observability context (the root `workflow_run` span is created against
    // the registered runtime's observability) and every engine signal reaches
    // the configured exporters — langfuse by default. A runtime without the
    // mastra workflow-registration surface (a duck-typed test double) keeps
    // the direct compiled-workflow run path.
    const workflow = this.bindCompiledWorkflow(
      compiled
    ) as MastraWorkflowLike;
    // SAA-836 O1: the OUR-node isolation exporter attributes mastra's
    // workflow-step spans to the canonical nodes of this document.
    this.observability?.decafExporter.trackNodes(
      (request.document.nodes ?? []).map((node) => ({
        id: node.id,
        kind: node.kind,
      }))
    );
    if (typeof workflow.createRun !== "function") {
      throw new GraphExecutionError(
        "Mastra backend received a workflow without a createRun method",
        GRAPH_MASTRA_AGENT_UNAVAILABLE,
        { workflowId: request.document.id }
      );
    }

    const bridge = new MastraEventBridge({
      runId,
      parentRunId: request.options.parentRunId,
      workflowId: request.document.id,
      document: request.document,
      sink,
      path: [],
    });

    configureMastraRunConcurrency(runId, request.options?.concurrency);
    let status: GraphExecutionStatus = GraphExecutionStatus.SUCCEEDED;
    let resolvedRunOutput: unknown = undefined;
    const signal = request.options?.abortSignal;
    try {
      const run = await workflow.createRun({ runId });
      let requestContext: RequestContext | undefined;
      if (request.options?.observability !== undefined) {
        requestContext = new RequestContext();
        requestContext.setRaw(
          MASTRA_OBSERVABILITY_SELECTION_KEY,
          graphObservabilityEnabled(request.options.observability, runId)
        );
      }
      const stream = await run.stream({
        inputData: request.inputs,
        ...(requestContext ? { requestContext } : {}),
        ...(signal ? { abortSignal: signal } : {}),
      });
      const execution = (async (): Promise<void> => {
        if (stream.fullStream) {
          await bridge.attach(stream.fullStream);
        }
        if (typeof run.getResult === "function") {
          resolvedRunOutput = await run.getResult();
        } else if (stream.result) {
          resolvedRunOutput = await stream.result;
        }
      })();
      await this.awaitTerminal(execution, signal, request.document.id);
      // A Mastra run does not reject on a step failure: it resolves with a
      // terminal result and closes the stream with a `workflow-finish` event. The
      // returned status must therefore be read from that terminal outcome, never
      // assumed from the bare fact that the await resolved. The bridge is the
      // authority because it emitted the matching terminal event; the run's own
      // result/status is the fallback when the stream was not observed.
      const terminal =
        bridge.terminalStatus ??
        mastraRunTerminalStatus(resolvedRunOutput) ??
        mastraRunTerminalStatus(stream.status);
      if (terminal) status = terminal;
    } catch (error) {
      status = GraphExecutionStatus.FAILED;
      await sink.emit({
        type: GraphExecutionEventType.WORKFLOW_FAILED,
        status,
        error: this.errorPayload(error),
      });
    } finally {
      releaseMastraRunConcurrency(runId);
      this.pinRuns.delete(runId);
    }

    // SAA-836 O1: persist a versioned replay snapshot of the terminal
    // outcome (replays layer) before the frame closes. Never fails the run.
    if (request.options?.replay !== false) {
      await this.recordReplaySnapshot({
        runId,
        workflowId: request.document.id,
        documentFingerprint: compiled.fingerprint,
        status,
        resolvedRunOutput,
      });
    }

    // The compiled workflow's final mapping produces the document's workflow
    // outputs. Record them on the frame, or the run result would report only
    // the inputs it was started with.
    if (status === GraphExecutionStatus.SUCCEEDED) {
      const finalOutput = isRecord(resolvedRunOutput)
        ? resolvedRunOutput["result"]
        : undefined;
      const valueStore = frame.valueStore as
        | { setWorkflowOutput?: (port: string, value: unknown) => void }
        | undefined;
      if (
        isRecord(finalOutput) &&
        typeof valueStore?.setWorkflowOutput === "function"
      ) {
        for (const port of request.document.outputs ?? []) {
          if (Object.prototype.hasOwnProperty.call(finalOutput, port.id)) {
            valueStore.setWorkflowOutput(port.id, finalOutput[port.id]);
          }
        }
      }
    }

    frame.finish();
    const pinnedNodes = pinningContext
      ? [...pinningContext.pinnedNodeIds]
      : [];
    return buildGraphExecutionResult(
      frame,
      request.document,
      request.inputs,
      status,
      {
        backend: MASTRA_BACKEND_FLAVOUR,
        documentFingerprint: compiled.fingerprint,
        ...(pinnedNodes.length > 0 ? { pinned: true, pinnedNodes } : {}),
      }
    );
  }

  /**
   * Bounds the translated run's terminal wait by the backend's run-level
   * `terminalTimeoutMs` and the caller's cancellation signal, mirroring the
   * Dagster observation bound. Exceeding the timeout fails closed with
   * {@link GRAPH_MASTRA_EXECUTE_TIMEOUT}; an abort fails closed with
   * {@link GRAPH_MASTRA_EXECUTE_ABORTED}. The underlying run is not force-killed
   * (Mastra owns run lifecycle), but the backend stops awaiting it so the run
   * slot and event bridge are released and the run cannot pin the process.
   *
   * @param execution - The in-flight run/stream/result promise.
   * @param signal - The caller's cancellation signal, when supplied.
   * @param workflowId - The workflow id the run belongs to (for error details).
   * @returns Resolves once the run terminates normally.
   * @throws {GraphExecutionError} on timeout or abort.
   */
  private async awaitTerminal(
    execution: Promise<void>,
    signal: AbortSignal | undefined,
    workflowId: string
  ): Promise<void> {
    const timeoutMs = this.terminalTimeoutMs;
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const cleanup = (): void => {
        if (timer) clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
      };
      const finish = (settle: () => void): void => {
        if (settled) return;
        settled = true;
        cleanup();
        settle();
      };
      const onAbort = (): void =>
        finish(() =>
          reject(
            new GraphExecutionError(
              `Mastra run for workflow '${workflowId}' was aborted`,
              GRAPH_MASTRA_EXECUTE_ABORTED,
              { workflowId }
            )
          )
        );
      if (signal?.aborted) {
        onAbort();
        return;
      }
      if (signal) signal.addEventListener("abort", onAbort, { once: true });
      if (timeoutMs > 0) {
        timer = setTimeout(
          () =>
            finish(() =>
              reject(
                new GraphExecutionError(
                  `Mastra run for workflow '${workflowId}' did not terminate within ${timeoutMs}ms`,
                  GRAPH_MASTRA_EXECUTE_TIMEOUT,
                  { workflowId, terminalTimeoutMs: timeoutMs }
                )
              )
            ),
          timeoutMs
        );
      }
      execution.then(
        () => finish(resolve),
        (error) => finish(() => reject(error))
      );
    });
  }

  /**
   * Binds a compiled workflow to the wired mastra runtime so its runs execute
   * under the runtime's own observability context (SAA-836 O1). The compiler
   * caches by document id and fingerprint, so a recompiled document either
   * matches the registered instance (no-op) or replaces it (`removeWorkflow`
   * + `addWorkflow`) before the run starts. Runtimes without the mastra
   * workflow-registration surface (duck-typed test doubles) return the
   * unbound compiled workflow, keeping the direct run path.
   *
   * @param compiled - The compilation to bind.
   * @returns The workflow to run: the runtime-bound compiled workflow when
   *   the runtime is mastra-native, else the unbound compiled workflow.
   */
  private bindCompiledWorkflow(
    compiled: ReturnType<MastraWorkflowCompiler["compile"]>
  ): unknown {
    const workflow = compiled.workflow;
    const runtime = this.runtime;
    if (!isRecord(runtime)) return workflow;
    const addWorkflow = runtime["addWorkflow"];
    const getWorkflow = runtime["getWorkflow"];
    if (typeof addWorkflow !== "function" || typeof getWorkflow !== "function") {
      return workflow;
    }
    const existing = (() => {
      // A real mastra runtime throws `MASTRA_GET_WORKFLOW_BY_ID_NOT_FOUND`
      // for an unregistered id; treat that as "not registered".
      try {
        return (getWorkflow as (id: string) => unknown).call(
          runtime,
          compiled.workflowId
        );
      } catch {
        return undefined;
      }
    })();
    if (existing !== workflow) {
      const removeWorkflow = runtime["removeWorkflow"];
      if (typeof removeWorkflow === "function" && existing !== undefined) {
        (removeWorkflow as (id: string) => unknown).call(
          runtime,
          compiled.workflowId
        );
      }
      (addWorkflow as (workflow: unknown, key?: string) => void).call(
        runtime,
        workflow,
        compiled.workflowId
      );
    }
    return workflow;
  }

  /**
   * Resumes a suspended Mastra run after enforcing the SAA-193 resume guard
   * (C13/C15/C16/C17/C18). The Mastra run snapshot is authoritative for the
   * suspended state; the current document fingerprint must match the snapshot
   * (C17). Returns the C18 audit record, never the raw `resumeData`.
   */
  async resume(
    runId: GraphRunId,
    request: MastraResumeRequest,
    ..._args: MaybeContextualArg<Context>
  ): Promise<MastraResumeAudit> {
    const reader = this.suspendStateReader;
    if (!reader) {
      throw new GraphExecutionError(
        "Mastra backend has no suspendStateReader configured; resume is not available",
        GRAPH_MASTRA_UNSUPPORTED_KIND,
        { runId }
      );
    }
    const snapshot = await reader.readRunState(runId, ..._args);
    if (!snapshot) {
      throw new GraphExecutionError(
        `Mastra backend has no suspended snapshot for run '${runId}'`,
        "GRAPH_MASTRA_RESUME_STATE_INVALID",
        { runId }
      );
    }
    const document = this.documents.get(snapshot.workflowId)?.document;
    if (!document) {
      throw new GraphExecutionError(
        `Mastra backend has no translated workflow '${snapshot.workflowId}'`,
        "GRAPH_MASTRA_RESUME_STATE_INVALID",
        { runId, workflowId: snapshot.workflowId }
      );
    }
    const allowlistedSteps = snapshot.suspendedSteps;
    const suspendedStep = request.step ?? snapshot.suspendedSteps[0] ?? "";
    const suspendedNode = (document.nodes ?? []).find(
      (node) => node.id === suspendedStep
    );
    const declaredResumeSchema = suspendedNode?.parameters?.["resumeSchema"];
    const resumeSchema = declaredResumeSchema
      ? assertMastraResumeSchemaSafe(declaredResumeSchema as never)
      : undefined;
    const audit = assertMastraResumeAllowed(
      request,
      {
        runId,
        workflowId: snapshot.workflowId,
        documentFingerprint: snapshot.documentFingerprint,
        status: snapshot.status,
        step: request.step ?? snapshot.suspendedSteps[0] ?? "",
        forEachIndex:
          request.forEachIndex ??
          snapshot.suspendedForEachIndexes?.[
            request.step ?? snapshot.suspendedSteps[0] ?? ""
          ],
        state: snapshot,
      },
      {
        maxResumeBytes: this.maxResumeBytes,
        allowlistedSteps,
        documentFingerprint: graphRunDocumentFingerprint(document),
        ...(resumeSchema ? { resumeSchema } : {}),
      }
    );

    const run = await this.loadRun(runId);
    if (!run || typeof run.resume !== "function") {
      throw new GraphExecutionError(
        `Mastra backend cannot resume run '${runId}': no resumable run handle`,
        GRAPH_MASTRA_UNSUPPORTED_KIND,
        { runId }
      );
    }
    await run.resume({
      step: audit.step,
      resumeData: request.resumeData,
      ...(audit.forEachIndex !== undefined
        ? { forEachIndex: audit.forEachIndex }
        : {}),
    });
    return audit;
  }

  /**
   * Resolves the owner recorded for a run (C23). The facade-resolved principal
   * bound onto `options.auth` is authoritative; when absent (a direct backend call)
   * the owner is resolved from the forwarded contextual arguments. Returns
   * `undefined` for owner-less runs, matching the service-layer owner-less
   * visibility rule.
   *
   * @param request - The execution request carrying the facade-resolved options.
   * @param args - The forwarded contextual arguments.
   * @returns The run's owner, or `undefined` when owner-less.
   */
  private callerOwnerOf(
    request: GraphBackendExecutionRequest,
    args: MaybeContextualArg<Context>
  ): string | undefined {
    const authUser = request.options?.auth?.user;
    if (typeof authUser === "string" && authUser.length > 0) {
      return authUser;
    }
    return mastraCallerOwnerOf(args);
  }

  /**
   * Releases the per-run catalogue state (C23). Removes the run's workflow
   * association and drops the translated document once no other live run still
   * references it, so the process-lifetime catalogue cannot grow unbounded and
   * widen the BOLA surface over time.
   *
   * @param runId - The completed run whose resources are released.
   */
  async release(runId: GraphRunId): Promise<void> {
    const workflowId = this.runWorkflows.get(runId);
    if (workflowId === undefined) return;
    this.runWorkflows.delete(runId);
    const stillReferenced = [...this.runWorkflows.values()].includes(workflowId);
    if (!stillReferenced) {
      this.documents.delete(workflowId);
    }
  }

  async dispose(): Promise<void> {
    this.compiler.clear();
    this.documents.clear();
    this.runWorkflows.clear();
    this.pinRuns.clear();
    this.runtime = undefined;
    this.managementManager = undefined;
    if (this.observability) {
      await this.observability.flush();
      await this.observability.shutdown();
      this.observability = undefined;
    }
    if (this.persistenceInstance && this.persistenceOwned) {
      await this.persistenceInstance.shutdown();
    }
    this.persistenceInstance = undefined;
    this.persistenceOwned = false;
    this.persistenceBroken = false;
    this.terminalTimeoutMs = MastraEnvironment.mastra.engine.terminalTimeoutMs;
    this.initialized = false;
  }

  /**
   * The routed per-layer persistence surface (SAA-836 O1), when it resolved.
   * The host-supplied surface ({@link MastraBackendConfig.persistence}) takes
   * precedence; otherwise the Environment-routed surface
   * (`MASTRA__PERSISTENCE__*`: replays → `fs`, cache → `ram`, pins → `fs`)
   * is created lazily on first use so hosts that never record pay nothing.
   * Undefined after a routing failure: persistence recording is auxiliary
   * (fail-open), while a restore of a missing snapshot still fails closed
   * inside the repository (R7).
   */
  get persistence(): MastraPersistence | undefined {
    return this.persistenceInstance;
  }

  /** Resolves the persistence surface, memoized and fail-open on routing failure. */
  private async persistenceFor(): Promise<MastraPersistence | undefined> {
    if (this.persistenceBroken) return undefined;
    if (this.persistenceInstance) return this.persistenceInstance;
    const hostPersistence = this._config?.persistence;
    if (hostPersistence) {
      this.persistenceInstance = hostPersistence;
      this.persistenceOwned = false;
      return this.persistenceInstance;
    }
    try {
      this.persistenceInstance = await createMastraPersistence();
      this.persistenceOwned = true;
      return this.persistenceInstance;
    } catch (error) {
      this.persistenceBroken = true;
      this.logger
        ?.for({ scope: "persistence" })
        .warn(`[mastra-persistence] routing failed; recording disabled: ${String(error)}`);
      return undefined;
    }
  }

  /**
   * The repository backing pinned node values: the routed `pins` persistence
   * layer (durable `fs` by default). The engine's pin/unpin entrypoints and the
   * compiled steps share this store, so a pin written by a completed run is
   * the one the next run reuses. Undefined when persistence routing failed; the
   * engine then falls back to its value adapter.
   *
   * @returns The pin repository, when the routed persistence resolved.
   */
  async pinningStore(): Promise<GraphValueRepository | undefined> {
    const persistence = await this.persistenceFor();
    if (!persistence) return undefined;
    const pins = (persistence as { pins?: GraphValueRepository }).pins;
    return pins ?? createGraphValueRepository(persistence.adapters.pins);
  }

  /**
   * Resolves the pinning context for a run id. Nested loop/sub-workflow runs
   * carry the base run id prefixed with their own path (`<base>:<node>:...`),
   * so an exact miss falls back to the owning base run.
   *
   * @param runId - The Mastra step's run id, when it exposes one.
   * @returns The owning run's pinning context, if any.
   */
  private pinContextFor(
    runId: string | undefined
  ): MastraPinningRunContext | undefined {
    if (!runId) return undefined;
    const exact = this.pinRuns.get(runId);
    if (exact) return exact;
    for (const [baseRunId, context] of this.pinRuns) {
      if (runId.startsWith(`${baseRunId}:`)) return context;
    }
    return undefined;
  }

  /**
   * Wraps a host/engine node step handler so every compiled step participates
   * in the decaf pinning layer. The handler's `createStep` is called at compile
   * time; the returned step's `execute` resolves the current run's pin context
   * at execution time, so a cached compilation still honours each run's pins.
   *
   * @param handler - The node-kind step handler to wrap.
   * @returns A handler that produces pinning-aware steps.
   */
  private pinAwareStepHandler(
    handler: MastraNodeStepHandler
  ): MastraNodeStepHandler {
    return {
      kind: handler.kind,
      createStep: (node: GraphNodeInstance, options) => {
        const step = handler.createStep(node, options) as
          | MastraStepLike
          | undefined;
        if (!step || typeof step.execute !== "function") return step;
        const execute = step.execute.bind(step);
        return {
          ...step,
          execute: async (args: Record<string, unknown>) => {
            const runId =
              typeof args?.["runId"] === "string"
                ? (args["runId"] as string)
                : undefined;
            const context = this.pinContextFor(runId);
            if (!context) return execute(args);
            const inputData = isRecord(args?.["inputData"])
              ? (args["inputData"] as Record<string, unknown>)
              : {};
            return this.executePinnedStep(
              context,
              node,
              inputData,
              async () => execute(args)
            );
          },
        };
      },
    };
  }

  /**
   * Runs one node step under the pinning policy: a valid pin is returned
   * without invoking the node, otherwise the step runs and its captured inputs
   * and outputs feed the pin store and the run frame.
   *
   * @param context - The run's pinning context.
   * @param node - The document node being executed.
   * @param inputData - The node's effective (routed) inputs.
   * @param run - Invokes the underlying step execution.
   * @returns The node's outputs.
   */
  private async executePinnedStep(
    context: MastraPinningRunContext,
    node: GraphNodeInstance,
    inputData: GraphExecutionValues,
    run: () => Promise<unknown>
  ): Promise<unknown> {
    const startedAt = new Date();
    context.inputsByNode.set(node.id, { ...inputData });
    const planNode = context.planNodeById.get(node.id);

    if (
      planNode &&
      context.usePinnedValues &&
      context.policy.shouldUsePinnedValue(planNode)
    ) {
      const dependencyFingerprints = context.service.computeDependencyFingerprints(
        context.plan,
        node.id,
        (dependencyId: string) => context.inputsByNode.get(dependencyId)
      );
      const cached = await context.service.readPinnedValue(
        context.workflowId,
        planNode,
        inputData,
        dependencyFingerprints,
        context.namespace
      );
      if (cached) {
        let outputs = cached.outputs;
        if (context.binaryStore) {
          outputs = await dehydrateGraphBinaries(
            outputs,
            context.binaryStore,
            context.binaryRunId
          );
        }
        context.outputsByNode.set(node.id, outputs);
        context.pinnedNodeIds.add(node.id);
        context.frame.recordNodeResult({
          nodeId: node.id,
          status: GraphExecutionStatus.CACHED,
          inputs: { ...inputData },
          outputs,
          startedAt,
          finishedAt: new Date(),
          fromCache: true,
          pinned: true,
          events: [],
        });
        await context.sink.emit({
          type: GraphExecutionEventType.NODE_CACHE_HIT,
          runId: context.runId,
          workflowId: context.workflowId,
          nodeId: node.id,
          path: [node.id],
          status: GraphExecutionStatus.CACHED,
          payload: { outputs, pinned: true },
        });
        return outputs;
      }
    }

    const output = await run();
    const outputs = isRecord(output) ? output : {};
    context.outputsByNode.set(node.id, outputs);
    context.frame.recordNodeResult({
      nodeId: node.id,
      status: GraphExecutionStatus.SUCCEEDED,
      inputs: { ...inputData },
      outputs,
      startedAt,
      finishedAt: new Date(),
      events: [],
    });

    if (
      planNode &&
      context.testStep !== true &&
      context.policy.shouldAutoPin(planNode)
    ) {
      try {
        await context.service.pinNode({
          document: context.document,
          plan: context.plan,
          result: this.pinningResultFor(context),
          nodeId: node.id,
          includeDependencies:
            context.policy.getPinningMetadata(planNode).includeDependencies,
          ...(context.namespace !== undefined
            ? { namespace: context.namespace }
            : {}),
        });
      } catch (error) {
        this.logger
          ?.for({ scope: "pinning" })
          .warn(
            `[mastra-pinning] auto-pin of node '${node.id}' failed: ${String(error)}`
          );
      }
    }
    return output;
  }

  /**
   * Builds the partial result the pinning service reads from while a run is
   * still executing (auto-pin strategy): the captured per-node inputs and
   * outputs so far.
   *
   * @param context - The run's pinning context.
   * @returns A result-shaped snapshot of the run so far.
   */
  private pinningResultFor(
    context: MastraPinningRunContext
  ): GraphExecutionResult {
    const nodeResults: Record<string, GraphNodeExecutionResult> = {};
    for (const [nodeId, outputs] of context.outputsByNode) {
      nodeResults[nodeId] = {
        nodeId,
        status: GraphExecutionStatus.SUCCEEDED,
        inputs: context.inputsByNode.get(nodeId) ?? {},
        outputs,
        startedAt: new Date(),
        events: [],
      };
    }
    return {
      runId: context.runId,
      workflowId: context.workflowId,
      status: GraphExecutionStatus.SUCCEEDED,
      document: context.document,
      inputs: {},
      outputs: {},
      nodeResults,
      events: [],
      startedAt: new Date(),
      finishedAt: new Date(),
    };
  }

  /**
   * Records the compiled-workflow cache ledger entry for a document (cache
   * layer, `ram` by default) and invalidates stale entries compiled from a
   * different fingerprint — the atomic cache invalidation on document change
   * (gate A: recompilation only when the document changes, never per run).
   * Ledger failures never fail the run (fail-open recording).
   */
  private async recordCacheLedger(compiled: { fingerprint: string }, workflowId: string): Promise<void> {
    const persistence = await this.persistenceFor();
    if (!persistence) return;
    try {
      await persistence.cache.record(workflowId, compiled.fingerprint);
      await persistence.cache.invalidate(workflowId, compiled.fingerprint);
    } catch (error) {
      this.logger
        ?.for({ scope: "persistence", layer: "cache" })
        .warn(`[mastra-persistence] cache ledger recording failed: ${String(error)}`);
    }
  }

  /**
   * Records a versioned replay snapshot of a run's terminal outcome (replays
   * layer, `fs` by default): a JSON-safe projection of the resolved run
   * output, status and fingerprint — restorable through
   * `persistence.replays.restore(runId, version?)`. Recording failures never
   * fail the run (fail-open recording).
   */
  private async recordReplaySnapshot(params: {
    runId: GraphRunId;
    workflowId: string;
    documentFingerprint: string;
    status: GraphExecutionStatus;
    resolvedRunOutput: unknown;
  }): Promise<void> {
    const persistence = await this.persistenceFor();
    if (!persistence) return;
    try {
      await persistence.replays.record({
        runId: params.runId,
        workflowId: params.workflowId,
        documentFingerprint: params.documentFingerprint,
        status: params.status,
        payload: {
          status: params.status,
          output: jsonSafeProjection(params.resolvedRunOutput),
        },
      });
    } catch (error) {
      this.logger
        ?.for({ scope: "persistence", layer: "replays" })
        .warn(`[mastra-persistence] replay recording failed: ${String(error)}`);
    }
  }

  /**
   * The configuration most recently resolved by {@link initialize}. Exposed so
   * `GraphExecutionEngine.initialize` can merge its facade-owned collaborators
   * over the host's keys (`mastra`, `stepHandlers`, `suspendStateReader`, ...)
   * instead of dropping them when it re-initializes the backend at boot.
   */
  get config(): MastraBackendConfig | undefined {
    return this._config;
  }

  /** Whether {@link initialize} has resolved. */
  get ready(): boolean {
    return this.initialized;
  }

  /**
   * The storage-wiring status resolved by the last {@link initialize} when the
   * host declared `MastraBackendConfig.storage` (SAA-926 §6.2); `undefined`
   * when the host declared no storage config. The acceptance seam for the
   * "storage configured and durable" check: `domains.workflows` must not be
   * `in-memory`/`absent` on a production host.
   */
  get storageStatus(): MastraStorageWiringStatus | undefined {
    return this._storageStatus;
  }

  private async loadRun(runId: GraphRunId): Promise<MastraRunLike | undefined> {
    const runtime = this.runtime;
    if (!isRecord(runtime)) return undefined;
    const getRun = runtime["getRun"];
    if (typeof getRun === "function") {
      const run = await (getRun as (id: string) => unknown).call(runtime, runId);
      return isRecord(run) ? (run as unknown as MastraRunLike) : undefined;
    }
    // SAA-926 §6.3: @mastra/core 1.77.0 exposes no public `getRun` on the
    // `Mastra` class, so a plain runtime left resume failing closed. Recover
    // the resumable run handle through mastra's own restart-recovery pattern:
    // resolve the persisted run record from the configured storage workflows
    // domain, then rebind the run id onto the live workflow via
    // `createRun({ runId })`.
    const recovered = await recoverMastraRunHandle(runtime, runId);
    return isRecord(recovered) ? (recovered as unknown as MastraRunLike) : undefined;
  }

  private errorPayload(error: unknown): {
    name: string;
    message: string;
    code?: string;
  } {
    if (error instanceof Error) {
      const graphCode = (error as unknown as { graphCode?: unknown }).graphCode;
      const code = (error as unknown as { code?: unknown }).code;
      const normalised =
        typeof graphCode === "string"
          ? graphCode
          : typeof code === "number"
            ? String(code)
            : typeof code === "string"
              ? code
              : undefined;
      return {
        name: error.name,
        message: error.message,
        ...(normalised !== undefined ? { code: normalised } : {}),
      };
    }
    return { name: "MastraError", message: String(error) };
  }
}
