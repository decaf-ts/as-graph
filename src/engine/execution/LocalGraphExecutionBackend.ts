/**
 * @module as-graph/execution/LocalGraphExecutionBackend
 * @summary Built-in reference graph execution backend (DECAF-50 §4.9).
 * @description The `RamAdapter` analogue of the engine abstraction seam: the
 * reference interpreter extracted verbatim from {@link GraphExecutionEngine}.
 * Given a resolved, topologically layered plan (and the canonical document for
 * translation parity), it executes nodes layer-by-layer, honours disabled-node
 * semantics, builds node inputs from routed edges/literal/expression bindings/
 * manifest defaults, validates executor outputs against the effective manifest,
 * routes values along activated data edges, and reports every transition through
 * the facade-owned {@link GraphExecutionEventSink}. All per-run state lives in
 * the facade-created {@link GraphExecutionFrame} carried by the sink; the backend
 * holds only the facade-provided collaborators (value adapter, optional code
 * sandbox evaluator, and owning engine reference).
 */
import type { Adapter, Context, MaybeContextualArg } from "@decaf-ts/core";
import { createHash } from "node:crypto";
import type { GraphExecutionEngine } from "./GraphExecutionEngine";
import type {
  GraphExecutionErrorPayload,
  GraphExecutionEvent,
  GraphJsonValue,
  GraphWorkflowDocument,
} from "../../shared/graph";
import {
  GRAPH_MAX_NODE_CONCURRENCY,
  GraphExecutionEventType,
  GraphExecutionStatus,
  GraphVisualState,
  graphObservabilityEnabled,
} from "../../shared/graph";
import {
  GRAPH_DEFAULT_CONCURRENCY,
  GRAPH_LOCAL_EXECUTION_BACKEND,
  GRAPH_LOCAL_UNSUPPORTED_NODE_KIND,
  GRAPH_MAX_FOREACH_ITERATIONS,
  GRAPH_MAX_LOOP_ITERATIONS,
  GRAPH_WORKFLOW_BOUNDARY,
} from "../constants";
import {
  graphNodeForwardsValues,
  graphNodeIsTrigger,
} from "./GraphNodeEngineRequirements";
import {
  dehydrateGraphBinaries,
  hydrateGraphBinaries,
} from "../binary/GraphBinaryStore";
import { graphNodeRequiresMastraEngine } from "./GraphNodeEngineRequirements";
import {
  GraphBreakSignal,
  GraphExecutionError,
  GraphRunCancelledError,
} from "../errors";
import type {
  GraphExecutionLimits,
  GraphExecutionOptions,
  GraphExecutionResult,
  GraphExecutionValues,
  GraphNodeExecutionRequest,
  GraphNodeExecutionResult,
  GraphResolvedCredentials,
  GraphRunId,
} from "../types";
import type { GraphExecutionPlan } from "../planning/GraphExecutionPlan";
import type { GraphExecutionPlanNode } from "../planning/GraphExecutionPlanNode";
import type { GraphExecutionPlanEdge } from "../planning/GraphExecutionPlanEdge";
import {
  GraphParameterValidator,
} from "../validation/GraphParameterValidator";
import { createGraphValueRepository } from "../store/GraphValueRepository";
import { graphNodeStreamsBinaries } from "../binary/GraphBinaryAccess";
import { graphMetrics, withGraphSpan } from "../telemetry/GraphTelemetry";
import {
  applyGraphInputBindings,
  collectGraphNodeCredentials,
  resolveGraphNodeParameters,
} from "./GraphNodeRequestResolution";
import type { GraphCachedValue } from "../store/GraphCachedValue";
import { GraphPinningService } from "../pinning/GraphPinningService";
import { GraphPinningPolicy } from "../pinning/GraphPinningPolicy";
import { GraphPinningDependencyResolver } from "../pinning/GraphPinningDependencyResolver";
import { GraphExecutionContext } from "./GraphExecutionContext";
import type { GraphExecutionFrame } from "./GraphExecutionFrame";
import { buildGraphExecutionResult } from "./GraphExecutionResult";
import type { CodeSandboxEvaluator } from "./CodeSandboxEvaluator";
import type {
  GraphBackendCapabilities,
  GraphBackendExecutionRequest,
  GraphBackendWorkflowStore,
  GraphBackendWorkflowSummary,
  GraphExecutionBackend,
  GraphFrameAwareEventSink,
  GraphResumeAudit,
  GraphResumeRequest,
} from "./GraphExecutionBackend";
import { GraphExecutionBackendRegistry } from "./GraphExecutionBackendRegistry";
import { GraphWaitResumeRegistry } from "./GraphWaitResumeRegistry";
import { graphAuthDataOf } from "../auth";
import type { GraphAuthData } from "../auth";

/**
 * Compiles a `{{ ... }}` text template into a JavaScript template literal so
 * the pluggable code sandbox evaluator can resolve its placeholders against
 * the same `$input`/`$vars`/`$item` bindings used by expression bindings.
 *
 * @param template - The persisted template body.
 * @returns A backtick-quoted template literal expression.
 */
/**
 * Finds the trailing Decaf context in forwarded contextual arguments.
 *
 * @param args - Contextual arguments forwarded through the catalogue seam.
 * @returns The context, or `undefined` when the caller supplied none.
 */
function contextArgOf(args: readonly unknown[]): Context | undefined {
  for (let index = args.length - 1; index >= 0; index -= 1) {
    const candidate = args[index];
    if (!candidate || typeof candidate !== "object") continue;
    const record = candidate as Record<string, unknown>;
    if (
      typeof record.get === "function" &&
      typeof record.accumulate === "function" &&
      record.cache !== undefined
    ) {
      return candidate as Context;
    }
  }
  return undefined;
}

/**
 * Resolves the caller's authenticated principal facts from forwarded args.
 *
 * @param args - Contextual arguments forwarded through the catalogue seam.
 * @returns The auth data (empty for a context-less caller).
 */
function callerAuthOf(args: readonly unknown[]): GraphAuthData {
  return graphAuthDataOf(contextArgOf(args));
}


/**
 * Internal feature switches for the local execution driver (SAA-4292
 * hardening). Every switch defaults to the behaviour the driver had before the
 * hardening, so omitting this input changes nothing. It is deliberately a
 * minimal internal input rather than the SAA-4287 `@driver`/`@observability`
 * decorator contract: it lets a run skip collaborators that are pure
 * observability or cache reads, without introducing a driver SPI or changing
 * node semantics, the document, the event contract, or the run lifecycle.
 */
export interface LocalExecutionFeatures {
  /**
   * Read pinned/cached node values before executing a node (subject to the
   * existing per-run `usePinnedValues` option). Defaults to `true`.
   */
  pinning: boolean;
  /**
   * Wrap each node execution in a `graph.node` telemetry span and record the
   * `graph_node_duration_seconds` metric. Defaults to `true`. With no
   * OpenTelemetry provider installed the instrumentation is a no-op, but it
   * still pays span/attribute allocation per node, so a latency-sensitive host
   * may disable it without changing execution or events.
   */
  telemetry: boolean;
}

/** The pre-hardening default: every feature switch enabled. */
export const DEFAULT_LOCAL_EXECUTION_FEATURES: Readonly<LocalExecutionFeatures> =
  Object.freeze({ pinning: true, telemetry: true });

/** Per-plan, lazily-built index of the data edges the executor actually walks. */
interface LocalPlanEdgeIndex {
  /** Data edges keyed by target node id (workflow-boundary targets excluded). */
  incomingData: Map<string, GraphExecutionPlanEdge[]>;
  /** Data edges keyed by source node id (workflow-boundary sources excluded). */
  outgoingData: Map<string, GraphExecutionPlanEdge[]>;
}

/** Cached declared port-id sets for an effective node manifest. */
interface LocalManifestPortIndex {
  inputs: Set<string>;
  outputs: Set<string>;
}

/** Cached declared port-id sets keyed by the stable manifest object. */
const manifestPortIndexes = new WeakMap<object, LocalManifestPortIndex>();

/**
 * Returns (and caches, when enabled) the declared input/output id sets for a
 * node manifest. The manifest object is stable for a catalogue-resolved node,
 * so rebuilding these sets on every node execution was pure per-run overhead.
 *
 * @param manifest - The effective node manifest.
 * @param cache - Whether to use the shared per-manifest cache (`DCFG-16`).
 * @returns The port-id sets, freshly built when `cache` is `false`.
 */
function manifestPortIndex(
  manifest: GraphExecutionPlanNode["manifest"],
  cache = true
): LocalManifestPortIndex {
  if (cache) {
    const cached = manifestPortIndexes.get(manifest);
    if (cached) return cached;
  }
  const index: LocalManifestPortIndex = {
    inputs: new Set(manifest.inputs.map((port) => port.id)),
    outputs: new Set(manifest.outputs.map((port) => port.id)),
  };
  if (cache) manifestPortIndexes.set(manifest, index);
  return index;
}

/**
 * Configuration for the {@link LocalGraphExecutionBackend}.
 */
export interface LocalGraphExecutionBackendConfig
  extends Record<string, unknown> {
  /** Decaf adapter backing cached/pinned value persistence. */
  valueAdapter: Adapter<any, any, any, any>;
  /** Optional pluggable code sandbox evaluator. */
  codeSandboxEvaluator?: CodeSandboxEvaluator;
  /**
   * Optional workflow catalogue port backing the listing/lookup capability.
   * Hosts pass their `GraphWorkflowService` here; when absent the backend
   * reports the capability as `not_supported` instead of returning an empty list.
   */
  workflowStore?: GraphBackendWorkflowStore;
  /**
   * The facade engine, exposed to node contexts and used for mediated catalogue
   * reads. Optional because a standalone backend can legitimately be booted
   * without an engine (the integration fixture boot does exactly that); such a
   * backend preserves the direct read path.
   */
  engine?: GraphExecutionEngine;
  /**
   * Internal feature switches for the local driver. Omitted fields default to
   * the pre-hardening behaviour (all enabled).
   */
  features?: Partial<LocalExecutionFeatures>;
}

/**
 * Merges the values several data edges route onto one input port.
 *
 * Branch joins route mutually-exclusive outputs onto the same port, so at most
 * one value is defined and it is passed through unchanged. A real fan-in of
 * item lists appends them in edge order, which is what a list-consuming node
 * expects from two producers. Mixed or scalar fan-ins have no lossless merge,
 * so the last defined value wins, as before.
 *
 * @param defined - The defined values, in edge order.
 * @returns The value the target port receives.
 */
export function mergeFanInValues(defined: unknown[]): unknown {
  if (defined.length === 0) return undefined;
  if (defined.length === 1) return defined[0];
  if (defined.every((value) => Array.isArray(value))) {
    return (defined as unknown[][]).flat();
  }
  return defined[defined.length - 1];
}

/**
 * Serializes an untrusted resume payload for hashing/auditing.
 *
 * @param value - The resume payload supplied by the restore caller.
 * @returns Its JSON serialization (`"null"` when absent).
 * @throws {GraphExecutionError} `GRAPH_WAIT_RESUME_INVALID` when the payload
 *   cannot be serialized (for example a circular structure).
 */
export function serializeResumeData(value: unknown): string {
  try {
    return JSON.stringify(value ?? null);
  } catch (error) {
    throw new GraphExecutionError(
      "Wait resume payload must be JSON-serializable",
      "GRAPH_WAIT_RESUME_INVALID",
      { cause: error instanceof Error ? error.message : String(error) }
    );
  }
}

/**
 * Built-in reference graph execution backend. Registers itself under
 * {@link GRAPH_LOCAL_EXECUTION_BACKEND} on construction.
 *
 * Per-run execution selectors on {@link GraphExecutionOptions} are honoured
 * alongside the native feature bag: `observability` gates node telemetry
 * spans/metrics through {@link graphObservabilityEnabled} (deterministic by run
 * id), with `telemetry.spans` and `telemetry.metrics` gated independently, and
 * top-level `pinning: false` suppresses both pin reads and auto-pin writes.
 * Undefined selectors preserve the previous behaviour. Node concurrency is
 * bounded by {@link GRAPH_MAX_NODE_CONCURRENCY}: a higher request fails closed
 * with `GRAPH_DRIVER_INVALID_SELECTOR` instead of being clamped.
 */
export class LocalGraphExecutionBackend
  implements GraphExecutionBackend<LocalGraphExecutionBackendConfig>
{
  /** This backend executes locally, in-process. */
  readonly local = true;

  /**
   * This backend executes code-mode surfaces host-side through the
   * facade-owned `CodeSandboxEvaluator` (SAA-193 C1).
   */
  readonly codeMode = "hostSide" as const;

  private valueAdapter!: Adapter<any, any, any, any>;
  private codeSandboxEvaluator?: CodeSandboxEvaluator;
  private workflowStore?: GraphBackendWorkflowStore;
  private engine?: GraphExecutionEngine;
  /** Effective internal feature switches (default: pre-hardening behaviour). */
  private features: LocalExecutionFeatures = { ...DEFAULT_LOCAL_EXECUTION_FEATURES };
  /** Per-plan data-edge indexes, built once per plan object. */
  private readonly planEdgeIndexes = new WeakMap<
    GraphExecutionPlan,
    LocalPlanEdgeIndex
  >();
  /** Stateless pinning collaborators, shared instead of rebuilt per node. */
  private readonly pinningPolicy = new GraphPinningPolicy();
  private readonly pinningDependencyResolver =
    new GraphPinningDependencyResolver();
  /** Cooperative waits backing the `resumeOn: "webhook"` Wait mode. */
  private readonly waitResumeRegistry = new GraphWaitResumeRegistry();

  constructor() {
    GraphExecutionBackendRegistry.register(
      GRAPH_LOCAL_EXECUTION_BACKEND,
      this
    );
  }

  /**
   * Resolves the backend's runtime collaborators. Called by the facade during
   * `GraphExecutionEngine.initialize`.
   *
   * @param config - The facade-provided collaborators.
   */
  async initialize(
    config: LocalGraphExecutionBackendConfig
  ): Promise<void> {
    this.valueAdapter = config.valueAdapter;
    this.codeSandboxEvaluator = config.codeSandboxEvaluator;
    this.workflowStore = config.workflowStore;
    this.engine = config.engine;
    this.features = {
      ...DEFAULT_LOCAL_EXECUTION_FEATURES,
      ...(config.features ?? {}),
    };
  }

  /**
   * Registers a cooperative resume wait for the `core.flow.delay` Wait node's
   * `resumeOn: "webhook"` mode (SAA-2849 / P4-01).
   *
   * The waiting node's promise resolves when
   * {@linkcode LocalGraphExecutionBackend.resume} receives the matching
   * `resumeData` through `GraphRunService.resumeRun`, rejects with
   * `GRAPH_WAIT_RESUME_TIMEOUT` when `timeoutMs` elapses first, and rejects with
   * `GRAPH_DELAY_ABORTED` when the run aborts.
   *
   * @param runId - The run whose execution is waiting.
   * @param step - The waiting node/step id.
   * @param timeoutMs - Optional timeout in milliseconds.
   * @param signal - Optional run abort signal.
   * @returns The untrusted resume payload.
   */
  async waitForResume(
    runId: GraphRunId,
    step: string,
    timeoutMs?: number,
    signal?: AbortSignal
  ): Promise<unknown> {
    return this.waitResumeRegistry.wait(runId, step, timeoutMs, signal);
  }

  /**
   * Resumes a local cooperative wait (SAA-2849 / P4-01).
   *
   * This is the local backend's SAA-196 `resume?()` extension for the Wait
   * node. It resolves the pending wait registered by `waitForResume` with the
   * caller's untrusted `resumeData` and returns a C18 audit record carrying a
   * hash/size of the payload — never the raw payload. A run with no pending wait
   * fails closed with `GRAPH_WAIT_RESUME_NOT_PENDING`.
   *
   * @param runId - The run to resume.
   * @param request - The resume request (step + untrusted payload).
   * @returns The C18 audit record for the accepted resume.
   * @throws {GraphExecutionError} `GRAPH_WAIT_RESUME_NOT_PENDING` when no wait
   *   matches, or `GRAPH_WAIT_RESUME_INVALID` when the payload is not serializable.
   */
  async resume(
    runId: GraphRunId,
    request: GraphResumeRequest
  ): Promise<GraphResumeAudit> {
    const resolved = this.waitResumeRegistry.resume(
      runId,
      request.step,
      request.resumeData
    );
    if (!resolved) {
      throw new GraphExecutionError(
        `Run '${runId}' has no pending Wait resume${
          request.step ? ` for step '${request.step}'` : ""
        }`,
        "GRAPH_WAIT_RESUME_NOT_PENDING",
        { runId, ...(request.step ? { step: request.step } : {}) }
      );
    }
    const serialized = serializeResumeData(resolved.resumeData);
    return {
      runId,
      step: resolved.step,
      ...(request.forEachIndex !== undefined
        ? { forEachIndex: request.forEachIndex }
        : {}),
      resumeDataHash: createHash("sha256").update(serialized).digest("hex"),
      resumeDataBytes: Buffer.byteLength(serialized, "utf8"),
      at: new Date().toISOString(),
    };
  }

  /**
   * Effective capability metadata: code-mode is host-side and workflow
   * listing/lookup is supported exactly when a catalogue port is wired in.
   */
  get capabilities(): GraphBackendCapabilities {
    const status = this.workflowStore ? "supported" : "not_supported";
    return {
      codeMode: this.codeMode,
      workflows: { list: status, get: status },
    };
  }

  /**
   * Lists the workflows visible to the requesting principal through the wired
   * `GraphWorkflowStore` port.
   *
   * @param args - Optional decaf contextual arguments forwarded to the store.
   * @returns Workflow summaries, newest first when the store orders them.
   * @throws {GraphExecutionError} when no workflow store is wired in.
   */
  async listWorkflows(
    ...args: MaybeContextualArg<Context>
  ): Promise<GraphBackendWorkflowSummary[]> {
    const store = this.workflowStore;
    if (!store) {
      throw new GraphExecutionError(
        "LocalGraphExecutionBackend has no workflowStore configured; workflow listing is not supported",
        "GRAPH_BACKEND_WORKFLOWS_NOT_SUPPORTED"
      );
    }
    const records = await store.listWorkflows(...args);
    return records.map((record) => ({
      id: record.workflowId,
      ...(record.name !== undefined ? { name: record.name } : {}),
      ...(record.updatedAt !== undefined && record.updatedAt !== null
        ? { updatedAt: record.updatedAt }
        : {}),
    }));
  }

  /**
   * Reads a single canonical workflow document through the wired
   * `GraphWorkflowStore` port.
   *
   * @param workflowId - The workflow id to read.
   * @param args - Optional decaf contextual arguments forwarded to the store.
   * @returns The canonical workflow document.
   * @throws {GraphExecutionError} when no workflow store is wired in.
   */
  async getWorkflow(
    workflowId: string,
    ...args: MaybeContextualArg<Context>
  ): Promise<GraphWorkflowDocument> {
    const store = this.workflowStore;
    if (!store) {
      throw new GraphExecutionError(
        "LocalGraphExecutionBackend has no workflowStore configured; workflow lookup is not supported",
        "GRAPH_BACKEND_WORKFLOWS_NOT_SUPPORTED"
      );
    }
    const document = await store.getDocument(workflowId, ...args);
    // The store enforces owner equality on the persisted row; this enforces the
    // document's workflow-level namespace/role requirements on the read side so
    // a sub-workflow lookup is mediated exactly like an execution. A standalone
    // backend may be booted without a facade engine (integration fixture boot);
    // in that case there is no validator to mediate the read, so the store's
    // ownership check remains the only gate and the direct read path is kept.
    if (this.engine) {
      this.engine.assertWorkflowReadAccess(document, callerAuthOf(args));
    }
    return document;
  }

  /**
   * Seeds canonical workflow documents into the wired `GraphWorkflowStore`
   * port so the local reference backend's catalogue serves them. Each document
   * is persisted through the store's own write path (`saveDocument`), so the
   * seed honours the same boundary validation and ownership rules as any other
   * write — never a bypass. The port must expose `saveDocument`; a read-only
   * store fails closed.
   *
   * @param documents - The canonical documents to persist.
   * @param args - Optional decaf contextual arguments forwarded to the store.
   * @returns The seeded workflow summaries.
   * @throws {GraphExecutionError} when no writable workflow store is wired in.
   */
  async seedWorkflows(
    documents: readonly GraphWorkflowDocument[],
    ...args: MaybeContextualArg<Context>
  ): Promise<GraphBackendWorkflowSummary[]> {
    const store = this.workflowStore;
    // Prefer the store's boot-seed surface (`seedDocument`) when it exposes one:
    // it skips (rather than fails on) a fixture id a durable store already holds
    // as a user-owned row, so host bootstrap cannot be failed by an ownership
    // collision (F2). Fall back to the plain write path for a store that only
    // exposes `saveDocument`.
    const seed = store?.seedDocument ?? store?.saveDocument;
    if (!store || typeof seed !== "function") {
      throw new GraphExecutionError(
        "LocalGraphExecutionBackend has no writable workflowStore configured; workflow seeding is not supported",
        "GRAPH_BACKEND_SEED_NOT_SUPPORTED"
      );
    }
    const summaries: GraphBackendWorkflowSummary[] = [];
    for (const document of documents) {
      const persisted = await seed.call(store, document.id, document, ...args);
      // `seedDocument` returns null when it skipped a foreign-owned row; every
      // other seed result is the persisted row. Only an explicit skip is omitted
      // from the seeded summary set.
      if (persisted === null) continue;
      summaries.push({
        id: document.id,
        ...(document.name !== undefined ? { name: document.name } : {}),
      });
    }
    return summaries;
  }

  /**
   * Returns the plan's data-only incoming/outgoing edge index, building it
   * once per plan object when caching is enabled. The executor walks data
   * edges for activation, input resolution, routing, and disabled-node
   * pass-through; previously each of those calls re-filtered
   * `plan.incomingByNode`/`outgoingByNode` for every node execution,
   * allocating a throwaway array per node.
   *
   * @param plan - The run's execution plan.
   * @param cache - Whether to use the per-plan cache (`DCFG-16`).
   * @returns The cached (or freshly built) data-only edge index.
   */
  private planEdgeIndex(
    plan: GraphExecutionPlan,
    cache = true
  ): LocalPlanEdgeIndex {
    if (cache) {
      const cached = this.planEdgeIndexes.get(plan);
      if (cached) return cached;
    }
    const incomingData = new Map<string, GraphExecutionPlanEdge[]>();
    const outgoingData = new Map<string, GraphExecutionPlanEdge[]>();
    for (const edge of plan.edges) {
      if (edge.type !== "data") continue;
      if (edge.targetNodeId !== GRAPH_WORKFLOW_BOUNDARY) {
        const list = incomingData.get(edge.targetNodeId);
        if (list) list.push(edge);
        else incomingData.set(edge.targetNodeId, [edge]);
      }
      if (edge.sourceNodeId !== GRAPH_WORKFLOW_BOUNDARY) {
        const list = outgoingData.get(edge.sourceNodeId);
        if (list) list.push(edge);
        else outgoingData.set(edge.sourceNodeId, [edge]);
      }
    }
    const index: LocalPlanEdgeIndex = { incomingData, outgoingData };
    if (cache) this.planEdgeIndexes.set(plan, index);
    return index;
  }

  /** Whether `DCFG-16` per-plan caching is enabled for the run. */
  private planCacheEnabled(opts: GraphExecutionOptions): boolean {
    return opts.nativeFeatures?.plan.cache !== false;
  }

  /**
   * @description Returns whether a native event mode keeps an event.
   * @summary `terminal` keeps only the workflow terminal lifecycle, node failures, and the
   * admission/validation events; `edgeEvents: false` drops edge events; `coalesced` drops the intermediate
   * `RUNNING`/`BLOCKED` visual states but always keeps the final node state. Terminal events are never dropped.
   * @param {GraphExecutionOptions["nativeFeatures"]} native - The resolved native feature set, when any.
   * @param {Partial<GraphExecutionEvent>} event - The candidate event before dispatch.
   * @returns {boolean} `true` when the event should be emitted under the native mode.
   */
  private shouldEmitNativeEvent(
    native: GraphExecutionOptions["nativeFeatures"],
    event: Partial<GraphExecutionEvent>
  ): boolean {
    if (!native) return true;
    const type = event.type;
    if (type === undefined) return true;
    if (type === GraphExecutionEventType.EDGE_STATE_CHANGED && !native.events.edgeEvents) {
      return false;
    }
    if (type === GraphExecutionEventType.EDGE_VALUE_ROUTED && !native.events.edgeEvents) {
      return false;
    }
    if (native.events.mode === "terminal") {
      return (
        type === GraphExecutionEventType.NODE_FAILED ||
        type === GraphExecutionEventType.WORKFLOW_STARTED ||
        type === GraphExecutionEventType.WORKFLOW_PLANNED ||
        type === GraphExecutionEventType.WORKFLOW_COMPLETED ||
        type === GraphExecutionEventType.WORKFLOW_FAILED ||
        type === GraphExecutionEventType.WORKFLOW_CANCELLED ||
        type === GraphExecutionEventType.WORKFLOW_SUSPENDED ||
        type === GraphExecutionEventType.WORKFLOW_RESUMED
      );
    }
    if (native.events.mode === "coalesced") {
      if (type === GraphExecutionEventType.NODE_STATE_CHANGED) {
        const status = (event as { payload?: { state?: string } }).payload?.state;
        if (status === GraphVisualState.RUNNING || status === GraphVisualState.BLOCKED) {
          return false;
        }
      }
    }
    return true;
  }

  /**
   * @description Projects a native event's output payload for `DCFG-4`.
   * @summary Only `NODE_OUTPUT` payloads are capped/stripped; the node's own result and value routing are
   * never affected. Non-full modes replace `outputs` with `outputsOmitted` and `outputKeys`.
   * @param {GraphExecutionOptions["nativeFeatures"]} native - The resolved native feature set, when any.
   * @param {Partial<GraphExecutionEvent>} event - The event to project.
   * @returns {Partial<GraphExecutionEvent>} The original event, or a copy with the projected payload.
   */
  private projectNativeEvent(
    native: GraphExecutionOptions["nativeFeatures"],
    event: Partial<GraphExecutionEvent>
  ): Partial<GraphExecutionEvent> {
    if (!native || native.events.outputPayloads === "full") return event;
    if (event.type !== GraphExecutionEventType.NODE_OUTPUT) return event;
    const payload = (event as { payload?: Record<string, unknown> }).payload;
    if (!payload || !("outputs" in payload)) return event;
    const { outputs, ...rest } = payload;
    const keys =
      outputs && typeof outputs === "object" && !Array.isArray(outputs)
        ? Object.keys(outputs as Record<string, unknown>)
        : [];
    return {
      ...event,
      payload: {
        ...rest,
        outputsOmitted: true,
        outputKeys: keys,
      },
    } as Partial<GraphExecutionEvent>;
  }

  /**
   * @description Applies `DCFG-5` result-retention to an execution result.
   * @summary `terminal` keeps only terminal lifecycle events and node failures, `none` returns an empty
   * array, and the default `full` is unchanged.
   * @param {GraphExecutionResult} result - The execution result to project.
   * @param {GraphExecutionOptions["nativeFeatures"]} native - The resolved native feature set, when any.
   * @returns {GraphExecutionResult} The result with its `events` array reduced according to the retention mode.
   */
  private applyNativeRetention(
    result: GraphExecutionResult,
    native: GraphExecutionOptions["nativeFeatures"]
  ): GraphExecutionResult {
    const mode = native?.events.retainInResult ?? "full";
    if (mode === "full") return result;
    if (mode === "none") return { ...result, events: [] };
    return {
      ...result,
      events: result.events.filter(
        (event) =>
          event.type === GraphExecutionEventType.NODE_FAILED ||
          event.type === GraphExecutionEventType.WORKFLOW_STARTED ||
          event.type === GraphExecutionEventType.WORKFLOW_PLANNED ||
          event.type === GraphExecutionEventType.WORKFLOW_COMPLETED ||
          event.type === GraphExecutionEventType.WORKFLOW_FAILED ||
          event.type === GraphExecutionEventType.WORKFLOW_CANCELLED ||
          event.type === GraphExecutionEventType.WORKFLOW_SUSPENDED ||
          event.type === GraphExecutionEventType.WORKFLOW_RESUMED
      ),
    };
  }

  /**
   * Executes a validated/resolved workflow's plan against the facade-owned
   * frame carried by the request's event sink.
   *
   * Per-run selectors are applied from `request.options`: `observability` gates
   * each node's telemetry span and duration metric through
   * {@link graphObservabilityEnabled} (deterministic for the run id), with
   * `native.telemetry.spans` and `native.telemetry.metrics` gating the span and
   * the metric independently; top-level `pinning: false` suppresses pin reads
   * and auto-pin writes while leaving the native `pinning` feature bag and
   * `usePinnedValues` untouched.
   *
   * @param request - The execution request.
   * @returns The complete execution result.
   * @throws {GraphExecutionError} when the request's sink is not the
   *   facade-created frame-aware sink.
   */
  async execute(
    request: GraphBackendExecutionRequest
  ): Promise<GraphExecutionResult> {
    const { document, plan, inputs, options: opts, events } = request;
    const sink = events as GraphFrameAwareEventSink;
    const frame = sink.frame;
    if (!frame) {
      throw new GraphExecutionError(
        "LocalGraphExecutionBackend requires the frame-bound event sink created by GraphExecutionEngine",
        "GRAPH_EXECUTION_FRAME_MISSING"
      );
    }
    const valueStore = frame.valueStore;
    const runId = frame.runId;
    const path = opts.path ?? [];
    const native = opts.nativeFeatures;
    // Validate the effective scheduler ceiling before any node can run so an
    // oversized request rejects with a typed error instead of being clamped.
    this.resolveLayerConcurrency(opts);
    const emitFn = async (
      partial: Partial<GraphExecutionEvent>
    ): Promise<void> => {
      if (!this.shouldEmitNativeEvent(native, partial)) return;
      await sink.emit(this.projectNativeEvent(native, partial));
    };

    try {
      for (const layer of plan.layers) {
        this.assertNotAborted(opts);
        await this.executeLayer(frame, plan, layer.nodes, opts, emitFn);
      }
      this.assertNotAborted(opts);

      const firstFailure = [...frame.nodeResults.values()].find(
        (result) => result.status === GraphExecutionStatus.FAILED
      );
      if (firstFailure?.error) {
        throw new GraphExecutionError(
          firstFailure.error.message,
          firstFailure.error.code ?? "GRAPH_EXECUTION_ERROR",
          firstFailure.error.details
        );
      }

      frame.finish();

      await sink.emit({
        type: GraphExecutionEventType.WORKFLOW_COMPLETED,
        runId,
        parentRunId: opts.parentRunId,
        workflowId: plan.workflowId,
        path,
        status: GraphExecutionStatus.SUCCEEDED,
        payload: { outputs: valueStore.getWorkflowOutputs() },
      });

      return this.applyNativeRetention(
        buildGraphExecutionResult(
          frame,
          document,
          inputs,
          GraphExecutionStatus.SUCCEEDED,
          opts.metadata
        ),
        native
      );
    } catch (error) {
      // A cooperative `GraphBreakSignal` is loop-control flow, not a workflow
      // failure: propagate it unchanged so the enclosing loop executor can stop
      // iterating instead of seeing a failed child run.
      if (error instanceof GraphBreakSignal) {
        frame.finish();
        throw error;
      }
      frame.finish();
      const errorPayload = this.toErrorPayload(error, native);

      if (
        error instanceof GraphRunCancelledError ||
        opts.abortSignal?.aborted === true
      ) {
        await sink.emit({
          type: GraphExecutionEventType.WORKFLOW_CANCELLED,
          runId,
          parentRunId: opts.parentRunId,
          workflowId: plan.workflowId,
          path,
          status: GraphExecutionStatus.CANCELLED,
          error: errorPayload,
        });

        return this.applyNativeRetention(
          buildGraphExecutionResult(
            frame,
            document,
            inputs,
            GraphExecutionStatus.CANCELLED,
            opts.metadata
          ),
          native
        );
      }

      await sink.emit({
        type: GraphExecutionEventType.WORKFLOW_FAILED,
        runId,
        parentRunId: opts.parentRunId,
        workflowId: plan.workflowId,
        path,
        status: GraphExecutionStatus.FAILED,
        error: errorPayload,
      });

      return this.applyNativeRetention(
        buildGraphExecutionResult(
          frame,
          document,
          inputs,
          GraphExecutionStatus.FAILED,
          opts.metadata
        ),
        native
      );
    }
  }

  /**
   * Executes a layer of nodes with the configured concurrency, rejecting any
   * effective concurrency above {@link GRAPH_MAX_NODE_CONCURRENCY} with
   * `GRAPH_DRIVER_INVALID_SELECTOR` instead of clamping.
   */
  private async executeLayer(
    frame: GraphExecutionFrame,
    plan: GraphExecutionPlan,
    nodes: GraphExecutionPlanNode[],
    opts: GraphExecutionOptions,
    emitFn: (event: Partial<GraphExecutionEvent>) => Promise<void>
  ): Promise<void> {
    const concurrency = this.resolveLayerConcurrency(opts);
    // Iterate the layer in place rather than copying it into a queue and
    // splicing a batch out of that copy, and skip `Promise.all` for a
    // single-node batch (the common shape of a linear graph).
    for (let start = 0; start < nodes.length; start += concurrency) {
      const end = Math.min(start + concurrency, nodes.length);
      if (end - start === 1) {
        await this.executeNode(frame, plan, nodes[start], opts, emitFn);
        continue;
      }
      const pending: Promise<void>[] = [];
      for (let cursor = start; cursor < end; cursor += 1) {
        pending.push(
          this.executeNode(frame, plan, nodes[cursor], opts, emitFn)
        );
      }
      await Promise.all(pending);
    }
  }

  /**
   * Resolves and validates the effective node concurrency for a layer.
   *
   * @param opts - Effective execution options.
   * @returns The floored in-flight node ceiling.
   * @throws {GraphExecutionError} `GRAPH_DRIVER_INVALID_SELECTOR` when the
   *   effective concurrency is non-finite, below 1, or above
   *   {@link GRAPH_MAX_NODE_CONCURRENCY}.
   */
  private resolveLayerConcurrency(opts: GraphExecutionOptions): number {
    const requestedConcurrency =
      opts.concurrency ??
      opts.nativeFeatures?.scheduler.concurrency ??
      GRAPH_DEFAULT_CONCURRENCY;
    if (
      typeof requestedConcurrency !== "number" ||
      !Number.isFinite(requestedConcurrency) ||
      requestedConcurrency < 1 ||
      requestedConcurrency > GRAPH_MAX_NODE_CONCURRENCY
    ) {
      throw new GraphExecutionError(
        `The node concurrency must be a finite number between 1 and ${GRAPH_MAX_NODE_CONCURRENCY}`,
        "GRAPH_DRIVER_INVALID_SELECTOR",
        {
          concurrency: requestedConcurrency,
          maxConcurrency: GRAPH_MAX_NODE_CONCURRENCY,
        }
      );
    }
    return Math.floor(requestedConcurrency);
  }

  /**
   * Executes a single node, honouring disabled-node semantics (§4.9).
   */
  private async executeNode(
    frame: GraphExecutionFrame,
    plan: GraphExecutionPlan,
    planNode: GraphExecutionPlanNode,
    opts: GraphExecutionOptions,
    emitFn: (event: Partial<GraphExecutionEvent>) => Promise<void>
  ): Promise<void> {
    this.assertNotAborted(opts);
    if (!this.isNodeActivated(frame, plan, planNode, opts)) {
      await this.skipInactiveNode(frame, plan, planNode, opts, emitFn);
      return;
    }
    if (planNode.instance.disabled === true) {
      await this.executeDisabledNode(frame, plan, planNode, opts, emitFn);
      return;
    }

    const startedAt = new Date();
    const nodePath = [...(opts.path ?? []), planNode.id];

    await emitFn({
      type: GraphExecutionEventType.NODE_STARTED,
      runId: frame.runId,
      workflowId: plan.workflowId,
      nodeId: planNode.id,
      path: nodePath,
      status: GraphExecutionStatus.RUNNING,
    });
    this.emitNodeStateChanged(
      frame,
      plan,
      planNode,
      nodePath,
      GraphVisualState.RUNNING,
      GraphExecutionStatus.RUNNING,
      emitFn
    );

    const inputs = await this.resolveNodeInputs(frame, plan, planNode, opts);

    // Cache-hit: check for a pinned value before executing the node. The
    // feature switch lets a run opt out of the pin store read; it defaults on.
    if (
      this.features.pinning &&
      opts.pinning !== false &&
      opts.nativeFeatures?.pinning.reads !== false &&
      opts.usePinnedValues
    ) {
      const cached = await this.tryPinnedValue(
        frame,
        plan,
        planNode,
        inputs,
        opts
      );
      if (cached) {
        // A pinned value's files are held by the pin; the run reusing them
        // holds them too, so its binary endpoint serves them.
        const pinnedStore = this.engine?.binaryStore;
        if (pinnedStore) {
          await dehydrateGraphBinaries(
            cached.outputs,
            pinnedStore,
            this.engine?.binaryRunIdOf(frame.runId) ?? frame.runId
          );
        }
        frame.valueStore.setNodeOutputs(planNode.id, cached.outputs);
        this.routeOutgoingEdges(
          frame,
          plan,
          planNode,
          cached.outputs,
          opts,
          emitFn
        );

        const finishedAt = new Date();
        const result: GraphNodeExecutionResult = {
          nodeId: planNode.id,
          status: GraphExecutionStatus.CACHED,
          inputs,
          outputs: cached.outputs,
          startedAt,
          finishedAt,
          fromCache: true,
          pinned: true,
          events: [],
        };
        frame.recordNodeResult(result);

        await emitFn({
          type: GraphExecutionEventType.NODE_CACHE_HIT,
          runId: frame.runId,
          workflowId: plan.workflowId,
          nodeId: planNode.id,
          path: nodePath,
          status: GraphExecutionStatus.CACHED,
          payload: { outputs: cached.outputs },
        });

        await emitFn({
          type: GraphExecutionEventType.NODE_COMPLETED,
          runId: frame.runId,
          workflowId: plan.workflowId,
          nodeId: planNode.id,
          path: nodePath,
          status: GraphExecutionStatus.SUCCEEDED,
          payload: { outputs: cached.outputs, fromCache: true },
        });
        this.emitNodeStateChanged(
          frame,
          plan,
          planNode,
          nodePath,
          GraphVisualState.SUCCEEDED,
          GraphExecutionStatus.SUCCEEDED,
          emitFn
        );
        return;
      }
    }

    try {
      const context = new GraphExecutionContext(
        frame.runId,
        opts.parentRunId,
        plan.workflowId,
        plan.resolved.document,
        planNode.instance,
        planNode.manifest,
        nodePath,
        emitFn,
        opts.metadata,
        this.engine,
        opts.abortSignal,
        this.executionLimits(opts),
        opts.nativeFeatures?.logging.runLogger !== false
      );

      const parameters = await this.resolveNodeParameters(
        planNode,
        inputs,
        opts
      );

      // Values travel between nodes as binary references; a node that reads
      // bytes gets them back inline. Structural nodes (loops, branches) only
      // forward values, so they keep the references and never copy bytes.
      const binaryStore = this.engine?.binaryStore;
      const binaryRunId = this.engine?.binaryRunIdOf(frame.runId) ?? frame.runId;
      // Streaming nodes read files through `context.binaries`; structural
      // nodes only forward them — neither gets hydrated bytes.
      const executorInputs =
        binaryStore &&
        !graphNodeForwardsValues(planNode.manifest) &&
        !graphNodeStreamsBinaries(planNode.manifest)
          ? await hydrateGraphBinaries(inputs, binaryStore, binaryRunId)
          : inputs;

      const request: GraphNodeExecutionRequest = {
        nodeId: planNode.id,
        kind: planNode.kind,
        inputs: executorInputs,
        parameters,
        credentials: this.collectCredentials(planNode),
        metadata: planNode.instance.metadata,
      };

      const nodeObservability = graphObservabilityEnabled(
        opts.observability,
        frame.runId
      );
      const nodeSpansEnabled =
        this.features.telemetry &&
        nodeObservability &&
        opts.nativeFeatures?.telemetry.spans !== false;
      const nodeMetricsEnabled =
        this.features.telemetry &&
        nodeObservability &&
        opts.nativeFeatures?.telemetry.metrics !== false;
      const nodeStarted = nodeMetricsEnabled ? performance.now() : 0;
      let nodeStatus = "succeeded";
      let rawOutputs: GraphExecutionValues | undefined;
      try {
        rawOutputs = nodeSpansEnabled
          ? await withGraphSpan(
              "graph.node",
              {
                "graph.run.id": frame.runId,
                "graph.node.id": planNode.id,
                "graph.node.kind": planNode.kind,
              },
              () =>
                this.invokeExecutor(
                  planNode,
                  request,
                  context
                ) as Promise<GraphExecutionValues>
            )
          : ((await this.invokeExecutor(
              planNode,
              request,
              context
            )) as GraphExecutionValues);
      } catch (error) {
        nodeStatus = "failed";
        throw error;
      } finally {
        if (nodeMetricsEnabled) {
          graphMetrics.nodeDuration.record(
            (performance.now() - nodeStarted) / 1000,
            { kind: planNode.kind, status: nodeStatus }
          );
        }
      }
      const validated = this.validateNodeOutputs(
        planNode,
        rawOutputs ?? {},
        this.planCacheEnabled(opts)
      );
      // Bytes leave the value flow here: every boundary downstream of this
      // point (value store, events, results, pins) sees references only.
      const outputs = binaryStore
        ? await dehydrateGraphBinaries(validated, binaryStore, binaryRunId)
        : validated;

      frame.valueStore.setNodeOutputs(planNode.id, outputs);
      this.routeOutgoingEdges(frame, plan, planNode, outputs, opts, emitFn);

      const finishedAt = new Date();
      const result: GraphNodeExecutionResult = {
        nodeId: planNode.id,
        status: GraphExecutionStatus.SUCCEEDED,
        inputs,
        outputs,
        startedAt,
        finishedAt,
        events: [],
      };
      frame.recordNodeResult(result);
      await this.maybeAutoPin(frame, plan, planNode, opts);

      await emitFn({
        type: GraphExecutionEventType.NODE_COMPLETED,
        runId: frame.runId,
        workflowId: plan.workflowId,
        nodeId: planNode.id,
        path: nodePath,
        status: GraphExecutionStatus.SUCCEEDED,
        payload: { outputs },
      });
      this.emitNodeStateChanged(
        frame,
        plan,
        planNode,
        nodePath,
        GraphVisualState.SUCCEEDED,
        GraphExecutionStatus.SUCCEEDED,
        emitFn
      );
    } catch (error) {
      // Loop-control flow is not a node failure: rethrow the break token so
      // the enclosing loop executor observes it rather than a FAILED node.
      if (error instanceof GraphBreakSignal) throw error;
      const finishedAt = new Date();
      const errorPayload = this.toErrorPayload(error, opts.nativeFeatures);
      const result: GraphNodeExecutionResult = {
        nodeId: planNode.id,
        status: GraphExecutionStatus.FAILED,
        inputs,
        error: errorPayload,
        startedAt,
        finishedAt,
        events: [],
      };
      frame.recordNodeResult(result);

      await emitFn({
        type: GraphExecutionEventType.NODE_FAILED,
        runId: frame.runId,
        workflowId: plan.workflowId,
        nodeId: planNode.id,
        path: nodePath,
        status: GraphExecutionStatus.FAILED,
        error: errorPayload,
      });
      this.emitNodeStateChanged(
        frame,
        plan,
        planNode,
        nodePath,
        GraphVisualState.FAILED,
        GraphExecutionStatus.FAILED,
        emitFn
      );

      if (opts.failFast ?? true) throw error;
    }
  }

  /**
   * Resolves whether a plan node is activated for execution under the
   * DECAF-50 §4.9 branch semantics. A node with no incoming data edges is
   * a root/source node and always runs. A node fed by one or more data
   * edges runs only when at least one of those edges was activated by a
   * routed upstream output port — a branch the upstream switch (or any
   * partial-output node) did not select leaves its downstream edges
   * unactivated, so the branch is never executed. Workflow-boundary edges
   * are active from the start because workflow inputs are seeded before
   * execution begins.
   */
  private isNodeActivated(
    frame: GraphExecutionFrame,
    plan: GraphExecutionPlan,
    planNode: GraphExecutionPlanNode,
    opts: GraphExecutionOptions
  ): boolean {
    const incoming =
      this.planEdgeIndex(plan, this.planCacheEnabled(opts)).incomingData.get(
        planNode.id
      ) ?? [];
    if (incoming.length === 0) return true;
    return incoming.some(
      (edge) =>
        edge.sourceNodeId === GRAPH_WORKFLOW_BOUNDARY ||
        frame.isDataEdgeActive(edge.id)
    );
  }

  /**
   * Skips a node whose incoming data edges were all left unactivated by an
   * upstream branch selection. The node is not executed and its outputs are
   * never routed or collected into workflow outputs (DECAF-50 §4.9).
   */
  private async skipInactiveNode(
    frame: GraphExecutionFrame,
    plan: GraphExecutionPlan,
    planNode: GraphExecutionPlanNode,
    opts: GraphExecutionOptions,
    emitFn: (event: Partial<GraphExecutionEvent>) => Promise<void>
  ): Promise<void> {
    const startedAt = new Date();
    const nodePath = [...(opts.path ?? []), planNode.id];

    await emitFn({
      type: GraphExecutionEventType.NODE_SKIPPED,
      runId: frame.runId,
      workflowId: plan.workflowId,
      nodeId: planNode.id,
      path: nodePath,
      status: GraphExecutionStatus.SKIPPED,
      payload: { reason: "branchNotSelected" },
    });

    const result: GraphNodeExecutionResult = {
      nodeId: planNode.id,
      status: GraphExecutionStatus.SKIPPED,
      inputs: {},
      startedAt,
      finishedAt: new Date(),
      events: [],
    };
    frame.recordNodeResult(result);
    this.emitNodeStateChanged(
      frame,
      plan,
      planNode,
      nodePath,
      GraphVisualState.SKIPPED,
      GraphExecutionStatus.SKIPPED,
      emitFn
    );
  }

  /**
   * Applies the explicit disabled-node semantics (§4.9):
   * `skip`, `passThroughFirstInput`, or `emitDefaults`, resolved from the
   * instance metadata, document settings, and the default.
   */
  private async executeDisabledNode(
    frame: GraphExecutionFrame,
    plan: GraphExecutionPlan,
    planNode: GraphExecutionPlanNode,
    opts: GraphExecutionOptions,
    emitFn: (event: Partial<GraphExecutionEvent>) => Promise<void>
  ): Promise<void> {
    const startedAt = new Date();
    const nodePath = [...(opts.path ?? []), planNode.id];
    const behavior = GraphParameterValidator.disabledBehaviorOf(
      planNode.instance,
      plan.resolved.document.settings
    );

    await emitFn({
      type: GraphExecutionEventType.NODE_SKIPPED,
      runId: frame.runId,
      workflowId: plan.workflowId,
      nodeId: planNode.id,
      path: nodePath,
      status: GraphExecutionStatus.SKIPPED,
      payload: { disabled: true, behavior },
    });

    if (behavior === "skip") {
      const result: GraphNodeExecutionResult = {
        nodeId: planNode.id,
        status: GraphExecutionStatus.SKIPPED,
        inputs: {},
        startedAt,
        finishedAt: new Date(),
        events: [],
      };
      frame.recordNodeResult(result);
      this.emitNodeStateChanged(
        frame,
        plan,
        planNode,
        nodePath,
        GraphVisualState.SKIPPED,
        GraphExecutionStatus.SKIPPED,
        emitFn
      );
      return;
    }

    const inputs = await this.resolveNodeInputs(frame, plan, planNode, opts);
    let outputs: GraphExecutionValues;

    if (behavior === "passThroughFirstInput") {
      const firstIncoming = this.planEdgeIndex(
        plan,
        this.planCacheEnabled(opts)
      ).incomingData.get(planNode.id)?.[0];
      const firstOutput = planNode.manifest.outputs[0]?.id ?? "value";
      const value = firstIncoming
        ? frame.valueStore.getPort(
            firstIncoming.sourceNodeId,
            firstIncoming.sourcePort
          )
        : Object.values(inputs)[0];
      outputs = { [firstOutput]: value };
    } else {
      // emitDefaults — every declared output port is emitted with its
      // declared default (absent a declared default, undefined).
      outputs = {};
      for (const port of planNode.manifest.outputs) {
        outputs[port.id] = port.metadata?.["defaultValue"];
      }
    }

    frame.valueStore.setNodeOutputs(planNode.id, outputs);
    this.routeOutgoingEdges(frame, plan, planNode, outputs, opts, emitFn);

    const result: GraphNodeExecutionResult = {
      nodeId: planNode.id,
      status: GraphExecutionStatus.SUCCEEDED,
      inputs,
      outputs,
      startedAt,
      finishedAt: new Date(),
      events: [],
    };
    frame.recordNodeResult(result);
    this.emitNodeStateChanged(
      frame,
      plan,
      planNode,
      nodePath,
      GraphVisualState.SUCCEEDED,
      GraphExecutionStatus.SUCCEEDED,
      emitFn
    );
  }

  /**
   * Invokes the node's catalogue-resolved executor (§4.9 request contract,
   * post-cutover: every executor receives the full request with
   * configuration and input data separated).
   *
   * The general engine declares the mastra AI family unsupported: a
   * `core.agent[.*]` node reaching this backend fails closed with
   * {@link GRAPH_LOCAL_UNSUPPORTED_NODE_KIND} rather than running a placeholder.
   */
  private async invokeExecutor(
    planNode: GraphExecutionPlanNode,
    request: GraphNodeExecutionRequest,
    context: GraphExecutionContext
  ): Promise<GraphExecutionValues> {
    if (graphNodeRequiresMastraEngine(planNode.kind)) {
      throw new GraphExecutionError(
        `Node '${planNode.id}' of kind '${planNode.kind}' requires the mastra engine, which the local backend does not provide`,
        GRAPH_LOCAL_UNSUPPORTED_NODE_KIND,
        {
          nodeId: planNode.id,
          kind: planNode.kind,
          backend: GRAPH_LOCAL_EXECUTION_BACKEND,
        }
      );
    }
    return await planNode.executor.execute(request, context);
  }

  /**
   * Validates executor outputs against the effective output manifest
   * (§4.9): unknown outputs are rejected by default; missing required
   * outputs fail the node. Lenient transition manifests (legacy
   * executor-only registrations) are exempt until cutover.
   *
   * @param {GraphExecutionPlanNode} planNode - The node whose outputs are validated.
   * @param {GraphExecutionValues} outputs - The raw executor outputs.
   * @param {boolean} [cache=true] - Whether to reuse the shared per-manifest port-id index (`DCFG-16`).
   * @returns {GraphExecutionValues} The validated outputs unchanged.
   */
  private validateNodeOutputs(
    planNode: GraphExecutionPlanNode,
    outputs: GraphExecutionValues,
    cache = true
  ): GraphExecutionValues {
    const manifest = planNode.manifest;
    if (manifest.policies?.allowUnknownOutputs === true) {
      return outputs;
    }

    const declaredOutputs = manifestPortIndex(manifest, cache).outputs;
    const unknownOutputs = Object.keys(outputs).filter(
      (key) => !declaredOutputs.has(key)
    );
    if (unknownOutputs.length > 0) {
      throw new GraphExecutionError(
        `Node '${planNode.id}' of kind '${planNode.kind}' produced unknown output(s): ${unknownOutputs.join(", ")}`,
        "GRAPH_OUTPUT_VALIDATION_FAILED",
        { nodeId: planNode.id, unknownOutputs }
      );
    }

    const missingRequired = manifest.outputs
      .filter((port) => port.required === true && !(port.id in outputs))
      .map((port) => port.id);
    if (missingRequired.length > 0) {
      throw new GraphExecutionError(
        `Node '${planNode.id}' of kind '${planNode.kind}' did not produce required output(s): ${missingRequired.join(", ")}`,
        "GRAPH_OUTPUT_VALIDATION_FAILED",
        { nodeId: planNode.id, missingRequired }
      );
    }

    return outputs;
  }

  /**
   * Collects the resolved credential references for a node: credential-type
   * parameter values plus the `credentials` record in instance metadata.
   * Documents carry references only — secret material never enters requests.
   */
  private collectCredentials(
    planNode: GraphExecutionPlanNode
  ): GraphResolvedCredentials {
    return collectGraphNodeCredentials(planNode.instance, planNode.manifest);
  }

  /**
   * Resolves a node's input values from routed data edges, literal bindings,
   * allowed expression bindings, and manifest port defaults (§4.9).
   *
   * When multiple edges target the same port, their values are spread into the
   * top-level inputs keyed by each edge's `sourcePort`. This allows multiple
   * workflow input badges to connect to a single port (e.g. the Code node's
   * `data` port) and have all values accessible directly as
   * `$input.{sourcePort}` (e.g. `$input.count`, `$input.text`).
   */
  private async resolveNodeInputs(
    frame: GraphExecutionFrame,
    plan: GraphExecutionPlan,
    planNode: GraphExecutionPlanNode,
    opts: GraphExecutionOptions
  ): Promise<GraphExecutionValues> {
    const incoming =
      this.planEdgeIndex(plan, this.planCacheEnabled(opts)).incomingData.get(
        planNode.id
      ) ?? [];
    // An entry (trigger) node has no upstream producer: the run payload is its
    // input. Seeding it keeps the local engine consistent with engines that
    // hand root steps the run's initial data, and gives a trigger something
    // other than `null` to emit.
    const inputs: GraphExecutionValues =
      incoming.length === 0 && graphNodeIsTrigger(planNode.manifest)
        ? frame.valueStore.getWorkflowInputs()
        : {};

    const edgesByTarget = new Map<string, typeof incoming>();
    for (const edge of incoming) {
      const list = edgesByTarget.get(edge.targetPort) ?? [];
      list.push(edge);
      edgesByTarget.set(edge.targetPort, list);
    }

    const declaredInputs = manifestPortIndex(
      planNode.manifest,
      this.planCacheEnabled(opts)
    ).inputs;
    for (const [targetPort, edges] of edgesByTarget) {
      if (edges.length === 1) {
        inputs[targetPort] = frame.valueStore.getPort(
          edges[0].sourceNodeId,
          edges[0].sourcePort
        );
      } else {
        const defined: unknown[] = [];
        for (const edge of edges) {
          const value = frame.valueStore.getPort(
            edge.sourceNodeId,
            edge.sourcePort
          );
          // The source-port spread must never overwrite one of the node's own
          // declared ports: a workflow input named like a configuration port
          // would otherwise silently replace that port's value.
          if (
            edge.sourcePort === targetPort ||
            !declaredInputs.has(edge.sourcePort)
          ) {
            inputs[edge.sourcePort] = value;
          }
          if (value !== undefined) defined.push(value);
        }
        inputs[targetPort] = mergeFanInValues(defined);
      }
    }

    // Literal bindings, expression bindings, and manifest defaults.
    await applyGraphInputBindings(
      planNode.instance,
      planNode.manifest,
      inputs,
      this.codeSandboxEvaluator,
      { metadata: opts.metadata, abortSignal: opts.abortSignal }
    );

    return inputs;
  }

  /**
   * Resolves a node's persisted parameters at execution time, evaluating any
   * `GraphValueTemplate` user property through the code-evaluator VM and
   * leaving straight literal values unchanged.
   */
  private async resolveNodeParameters(
    planNode: GraphExecutionPlanNode,
    inputs: GraphExecutionValues,
    opts: GraphExecutionOptions
  ): Promise<Record<string, GraphJsonValue>> {
    return resolveGraphNodeParameters(
      planNode.instance,
      inputs,
      this.codeSandboxEvaluator,
      { metadata: opts.metadata, abortSignal: opts.abortSignal }
    );
  }

  /**
   * @description Attempts to read a pinned value for the node.
   * @summary Returns the cached outputs when a valid pinned value exists, or `undefined` to proceed with
   * normal execution. Dependency fingerprints are skipped when `native.pinning.fingerprints` is `false`.
   * The caller skips this read entirely when the run's top-level `pinning` option is `false`.
   * @param {GraphExecutionFrame} frame - The run frame holding the value store and node results.
   * @param {GraphExecutionPlan} plan - The run's execution plan.
   * @param {GraphExecutionPlanNode} planNode - The node whose pinned value is checked.
   * @param {GraphExecutionValues} inputs - The resolved node inputs.
   * @param {GraphExecutionOptions} opts - The effective run options and native features.
   * @returns {Promise<GraphCachedValue | undefined>} The cached value, or `undefined` when no pin applies.
   */
  private async tryPinnedValue(
    frame: GraphExecutionFrame,
    plan: GraphExecutionPlan,
    planNode: GraphExecutionPlanNode,
    inputs: GraphExecutionValues,
    opts: GraphExecutionOptions
  ): Promise<GraphCachedValue | undefined> {
    const cache = this.planCacheEnabled(opts);
    const policy = cache ? this.pinningPolicy : new GraphPinningPolicy();
    if (!policy.shouldUsePinnedValue(planNode)) return undefined;

    const service = this.createPinningService(frame, cache);
    const depFingerprints =
      opts.nativeFeatures?.pinning.fingerprints === false
        ? {}
        : this.computeDependencyFingerprints(frame, plan, planNode.id, cache);
    return service.readPinnedValue(
      plan.workflowId,
      planNode,
      inputs,
      depFingerprints
    );
  }

  /**
   * Recursively computes fingerprints for all upstream dependencies of a node
   * using the results already accumulated in the frame.
   *
   * @param {GraphExecutionFrame} frame - The run frame holding accumulated node results.
   * @param {GraphExecutionPlan} plan - The run's execution plan.
   * @param {string} nodeId - The node whose upstream dependency fingerprints to compute.
   * @param {boolean} [cache=true] - Whether to reuse the shared pinning collaborators (`DCFG-16`).
   * @returns {Record<string, string>} Dependency node ids mapped to their fingerprints.
   */
  private computeDependencyFingerprints(
    frame: GraphExecutionFrame,
    plan: GraphExecutionPlan,
    nodeId: string,
    cache = true
  ): Record<string, string> {
    const service = this.createPinningService(frame, cache);
    const resolver = cache
      ? this.pinningDependencyResolver
      : new GraphPinningDependencyResolver();
    const deps = resolver.getDependencies(plan, nodeId);
    const fingerprints: Record<string, string> = {};
    for (const dep of deps) {
      const node = plan.nodes.find((n) => n.id === dep);
      if (node) {
        const depResult = frame.nodeResults.get(dep);
        const inputs = depResult?.inputs ?? {};
        const nestedDeps = this.computeDependencyFingerprints(
          frame,
          plan,
          dep,
          cache
        );
        fingerprints[dep] = service.computeFingerprint(
          plan.workflowId,
          node,
          inputs,
          nestedDeps
        );
      }
    }
    return fingerprints;
  }

  /**
   * Routes a node's outputs to downstream inputs and workflow outputs along
   * data edges (connection edges are structural and never route values).
   *
   * An edge is traversed only when the source node actually emitted the
   * edge's `sourcePort` (DECAF-50 §4.9 branch semantics). A node that
   * emitted a subset of its declared outputs — e.g. a switch that selected
   * one case — therefore activates only the downstream branch edges of the
   * emitted ports; unselected branch edges are left unactivated, so their
   * downstream nodes are skipped and never contribute to workflow outputs.
   * Emitting an output port explicitly with `undefined` still counts as
   * activated (the port was produced by the executor).
   */
  private routeOutgoingEdges(
    frame: GraphExecutionFrame,
    plan: GraphExecutionPlan,
    planNode: GraphExecutionPlanNode,
    outputs: GraphExecutionValues,
    opts: GraphExecutionOptions,
    emitFn: (event: Partial<GraphExecutionEvent>) => Promise<void>
  ): void {
    const outgoing =
      this.planEdgeIndex(plan, this.planCacheEnabled(opts)).outgoingData.get(
        planNode.id
      ) ?? [];
    for (const edge of outgoing) {
      if (!Object.prototype.hasOwnProperty.call(outputs, edge.sourcePort)) {
        // The source node did not emit this output port: the edge's branch
        // was not selected, so no value is routed.
        continue;
      }
      const value = outputs[edge.sourcePort];
      frame.activateDataEdge(edge.id);
      if (edge.targetNodeId === GRAPH_WORKFLOW_BOUNDARY) {
        frame.valueStore.setWorkflowOutput(edge.targetPort, value);
      }
      this.emitEdgeStateChanged(
        frame,
        plan,
        planNode,
        edge,
        GraphVisualState.SUCCEEDED,
        GraphExecutionStatus.SUCCEEDED,
        emitFn
      );
      emitFn({
        type: GraphExecutionEventType.EDGE_VALUE_ROUTED,
        runId: frame.runId,
        workflowId: plan.workflowId,
        edgeId: edge.id,
        nodeId: planNode.id,
        path: [],
        payload: { edge, value },
      }).catch(() => {
        // observer failures must not crash
      });
    }
  }

  /**
   * Emits a `NODE_STATE_CHANGED` event (DECAF-48 §4.4) carrying the given
   * visual state for the node. Rides the existing Observable pipeline; no
   * second out-of-band channel.
   */
  private emitNodeStateChanged(
    frame: GraphExecutionFrame,
    plan: GraphExecutionPlan,
    planNode: GraphExecutionPlanNode,
    nodePath: string[],
    state: GraphVisualState,
    status: GraphExecutionStatus | undefined,
    emitFn: (event: Partial<GraphExecutionEvent>) => Promise<void>
  ): void {
    emitFn({
      type: GraphExecutionEventType.NODE_STATE_CHANGED,
      runId: frame.runId,
      workflowId: plan.workflowId,
      nodeId: planNode.id,
      path: nodePath,
      status,
      payload: {
        nodeId: planNode.id,
        state,
        runId: frame.runId,
        workflowId: plan.workflowId,
        status,
      },
    }).catch(() => {
      // observer failures must not crash execution
    });
  }

  /**
   * Emits an `EDGE_STATE_CHANGED` event (DECAF-48 §4.4) carrying the given
   * visual state for a routed edge.
   */
  private emitEdgeStateChanged(
    frame: GraphExecutionFrame,
    plan: GraphExecutionPlan,
    planNode: GraphExecutionPlanNode,
    edge: GraphExecutionPlanEdge,
    state: GraphVisualState,
    status: GraphExecutionStatus | undefined,
    emitFn: (event: Partial<GraphExecutionEvent>) => Promise<void>
  ): void {
    emitFn({
      type: GraphExecutionEventType.EDGE_STATE_CHANGED,
      runId: frame.runId,
      workflowId: plan.workflowId,
      edgeId: edge.id,
      nodeId: planNode.id,
      path: [],
      status,
      payload: {
        edgeId: edge.id,
        state,
        runId: frame.runId,
        workflowId: plan.workflowId,
        nodeId: planNode.id,
        status,
      },
    }).catch(() => {
      // observer failures must not crash execution
    });
  }

  /**
   * Creates a {@link GraphPinningService} backed by the run's value store
   * adapter.
   *
   * @param {GraphExecutionFrame} frame - The run frame supplying the value store adapter.
   * @param {boolean} [cache=true] - Whether to reuse the shared stateless policy/dependency collaborators (`DCFG-16`).
   * @returns {GraphPinningService} The pinning service bound to this run's store.
   */
  private createPinningService(
    frame: GraphExecutionFrame,
    cache = true
  ): GraphPinningService {
    const adapter = frame.valueStore.getAdapter() ?? this.valueAdapter;
    const store = createGraphValueRepository(adapter);
    const policy = cache ? this.pinningPolicy : new GraphPinningPolicy();
    const resolver = cache
      ? this.pinningDependencyResolver
      : new GraphPinningDependencyResolver();
    return new GraphPinningService(
      store,
      policy,
      resolver,
      this.engine?.binaryStore
    );
  }

  /**
   * Resolves the effective loop-iteration ceilings for a run. A node-level
   * `maxIterations` can never exceed these; loop executors read them from the
   * node context.
   */
  private executionLimits(
    opts: GraphExecutionOptions
  ): GraphExecutionLimits {
    return {
      maxLoopIterations:
        opts.maxLoopIterations ?? GRAPH_MAX_LOOP_ITERATIONS,
      maxForeachIterations:
        opts.maxForeachIterations ?? GRAPH_MAX_FOREACH_ITERATIONS,
    };
  }

  private assertNotAborted(opts: GraphExecutionOptions): void {
    if (opts.abortSignal?.aborted === true) {
      throw new GraphRunCancelledError(opts.runId ?? "unknown");
    }
  }

  /**
   * @description Persists a completed node's outputs when its pinning strategy is `automatic` (`DCFG-10`).
   * @summary The run's top-level `pinning: false` option suppresses the write, as does
   * `native.pinning.writes: "off"`; the default `auto` honours the node's pin strategy. Pin failures
   * never fail the node execution.
   * @param {GraphExecutionFrame} frame - The run frame holding the value store and node results.
   * @param {GraphExecutionPlan} plan - The run's execution plan.
   * @param {GraphExecutionPlanNode} planNode - The node that just completed.
   * @param {GraphExecutionOptions} opts - The effective run options and native features.
   * @returns {Promise<void>} Resolves after the best-effort pin write.
   */
  private async maybeAutoPin(
    frame: GraphExecutionFrame,
    plan: GraphExecutionPlan,
    planNode: GraphExecutionPlanNode,
    opts: GraphExecutionOptions
  ): Promise<void> {
    if (!this.features.pinning) return;
    if (opts.pinning === false) return;
    if (opts.nativeFeatures?.pinning.writes === "off") return;
    const cache = this.planCacheEnabled(opts);
    const policy = cache ? this.pinningPolicy : new GraphPinningPolicy();
    if (!policy.shouldAutoPin(planNode)) return;
    try {
      const service = this.createPinningService(frame, cache);
      const result: GraphExecutionResult = {
        runId: frame.runId,
        workflowId: plan.workflowId,
        status: GraphExecutionStatus.RUNNING,
        document: plan.resolved.document,
        inputs: {},
        outputs: {},
        nodeResults: Object.fromEntries(frame.nodeResults),
        events: [],
        startedAt: frame.startedAt,
        finishedAt: new Date(),
        metadata: opts.metadata,
      };
      await service.pinNode({
        document: plan.resolved.document,
        plan,
        result,
        nodeId: planNode.id,
        includeDependencies:
          policy.getPinningMetadata(planNode).includeDependencies,
      });
    } catch {
      // Auto-pin is a cache/durability optimization: a failed pin must not
      // fail the node or the run.
    }
  }

  /**
   * @description Converts an error into a serialized payload.
   * @summary Includes the stack unless `native.errorPayload.stack` is `false`.
   * @param {unknown} error - The thrown value to serialize.
   * @param {GraphExecutionOptions["nativeFeatures"]} [native] - The resolved native feature set, when any.
   * @returns {GraphExecutionErrorPayload} The serialized error payload.
   */
  private toErrorPayload(
    error: unknown,
    native?: GraphExecutionOptions["nativeFeatures"]
  ): GraphExecutionErrorPayload {
    if (error instanceof Error) {
      const includeStack = native?.errorPayload.stack !== false;
      return {
        name: error.name,
        message: error.message,
        ...(includeStack ? { stack: error.stack } : {}),
        code:
          (error as any).graphCode ??
          (typeof (error as any).code === "number"
            ? String((error as any).code)
            : (error as any).code),
      };
    }
    return { name: "UnknownError", message: String(error) };
  }
}
