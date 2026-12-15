/**
 * @module as-graph/execution/GraphExecutionEngine
 * @summary Reference graph execution engine (DECAF-50 §4.9).
 * @description Executes canonical {@link GraphWorkflowDocument}s. The public
 * `execute(document, inputs, options)` entrypoint performs resolution
 * internally: the document runs through the nine-stage §4.8 validation gate
 * (structured issue accumulation), is resolved against the trusted backend
 * catalogue into a {@link GraphResolvedWorkflow}, planned by the
 * {@link GraphExecutionPlanner} (resolved workflows only — never raw
 * definitions), and executed layer by layer. Node inputs are built from
 * routed edges, literal bindings, allowed expressions, manifest defaults,
 * and node parameters; configuration and input data are separated in the
 * {@link GraphNodeExecutionRequest}. Executor outputs are validated against
 * the effective output manifest. Disabled nodes follow the explicit
 * {@link GraphDisabledNodeBehavior} semantics. Events are emitted through
 * Decaf's Observable pipeline, including the DECAF-48 §4.4 visual-state
 * events and the `graph.run.log` run-log channel.
 */
import {
  Adapter,
  ClientBasedService,
  type Context,
  type ContextualArgs,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import type {
  GraphExecutionEvent,
  GraphWorkflowDocument,
  GraphWorkflowPortInstance,
} from "../../shared/graph";

import {
  GRAPH_DEFAULT_CONCURRENCY,
  GRAPH_MAX_CHILD_RUNS,
  GRAPH_MAX_FOREACH_ITERATIONS,
  GRAPH_MAX_LOOP_ITERATIONS,
  GRAPH_MAX_SUB_WORKFLOW_DEPTH,
  GRAPH_LOCAL_UNSUPPORTED_NODE_KIND,
  GRAPH_LOCAL_EXECUTION_BACKEND,
} from "../constants";
import {
  GraphExecutionEventType,
  GraphExecutionStatus,
  isGraphJsonSafeValue,
  isGraphTestStepTarget,
  isGraphWorkflowDocumentShape,
} from "../../shared/graph";
import {
  GraphExecutionError,
  GraphPinningError,
  GraphRunCancelledError,
} from "../errors";
import { graphNodeRequiresMastraEngine } from "./GraphNodeEngineRequirements";
import {
  GraphNodeCredentialResolver,
  type GraphNodeCredentialServices,
} from "../credentials/GraphNodeCredentials";
import type {
  GraphExecutionOptions,
  GraphExecutionResult,
  GraphExecutionValues,
  GraphPinNodeOptions,
  GraphUnpinNodeOptions,
} from "../types";
import type { GraphExecutionObserver } from "../events/GraphExecutionObserver";
import { GraphExecutionEventEmitter } from "../events/GraphExecutionEventEmitter";
import { GraphExecutionEventFactory } from "../events/GraphExecutionEventFactory";
import type { GraphNodeExecutorRegistry } from "../registry/GraphNodeExecutorRegistry";
import type { GraphNodeCatalogue } from "../catalog/GraphNodeCatalogue";
import { GraphExecutionPlanner } from "../planning/GraphExecutionPlanner";
import {
  GraphWorkflowDocumentValidator,
  type GraphWorkflowDocumentValidationLimits,
} from "../validation/GraphWorkflowDocumentValidator";
import type { GraphCredentialAuthorizer } from "../validation/GraphCredentialReferenceValidator";
import type { GraphWorkflowValidationResult } from "../validation/GraphValidationIssue";
import { GraphDocumentValidationError } from "../validation/GraphValidationErrors";
import {
  createGraphValueRepository,
  type GraphValueRepository,
} from "../store/GraphValueRepository";
import type { GraphExecutionPlan } from "../planning/GraphExecutionPlan";
import type { GraphRun } from "../runs/types";
import { GraphPinningService } from "../pinning/GraphPinningService";
import { GraphPinningPolicy } from "../pinning/GraphPinningPolicy";
import { GraphPinningDependencyResolver } from "../pinning/GraphPinningDependencyResolver";
import { GraphExecutionFrame } from "./GraphExecutionFrame";
import { graphRunDocumentFingerprint } from "../runs/GraphRunFingerprint";
import { GraphWebhookResponseRegistry } from "./GraphWebhookResponseRegistry";
import {
  createGraphDataTableRepository,
  type GraphDataTableRepository,
} from "../store/GraphDataTableRepository";
import type { CodeSandboxEvaluator } from "./CodeSandboxEvaluator";
import { graphNestLoopBodies } from "../../shared/graph/document/GraphLoopBodyLayout";
import {
  InMemoryGraphBinaryStore,
  type GraphBinaryStore,
} from "../binary/GraphBinaryStore";
import {
  GraphEngineEventSink,
  resolveGraphBackendCapabilities,
  type GraphBackendCapabilities,
  type GraphBackendWorkflowStore,
  type GraphBackendWorkflowSummary,
  type GraphExecutionBackend,
} from "./GraphExecutionBackend";
import { detectGraphCodeModeBlockingSurfaces } from "./GraphCodeMode";
import { GraphExecutionBackendRegistry } from "./GraphExecutionBackendRegistry";
import { LocalGraphExecutionBackend } from "./LocalGraphExecutionBackend";
import {
  resolveGraphExecution,
  type GraphExecutionSelection,
} from "./GraphExecutionResolver";
import { GraphDriverRouter } from "./GraphDriverRouter";
import type {
  GraphConfiguredDriverId,
  GraphNativeDriverFeatures,
} from "../../shared/graph";
import {
  GraphAuthValidator,
  graphAuthDataOf,
  mergeGraphAuthData,
  type GraphNamespaceMatchOptions,
} from "../auth";
import {
  buildGraphTestStepScope,
  resolveGraphTestStepBudget,
  type GraphTestStepExecutionRequest,
  type GraphTestStepExecutionResult,
} from "../runs/GraphTestStep";

/**
 * Facade-owned backend-config keys the facade is the sole authority for. A value
 * under one of these keys in a backend's retained `config` must never survive the
 * engine's re-initialization merge unless the facade itself set it.
 */
const FACADE_OWNED_BACKEND_CONFIG_KEYS: ReadonlySet<string> = new Set([
  "engine",
  "valueAdapter",
  "codeSandboxEvaluator",
  "workflowStore",
]);

/**
 * Resolves the authenticated principal carried by forwarded contextual args.
 *
 * @param args - Contextual arguments forwarded to a catalogue seam.
 * @returns The caller's auth facts (empty when no Decaf context is present).
 */
function graphAuthOfContextualArgs(args: readonly unknown[]): ReturnType<
  typeof graphAuthDataOf
> {
  for (let index = args.length - 1; index >= 0; index -= 1) {
    const candidate = args[index];
    if (!candidate || typeof candidate !== "object") continue;
    const record = candidate as Record<string, unknown>;
    if (
      typeof record.get === "function" &&
      typeof record.accumulate === "function" &&
      record.cache !== undefined
    ) {
      return graphAuthDataOf(candidate as Context);
    }
  }
  return {};
}

/**
 * Strips facade-owned keys from a backend's retained configuration that the facade
 * did not itself set (defense in depth). A backend's `config` getter may derive
 * from lower-trust input; without this guard a same-key value would survive the
 * merge whenever the facade omits that key and become a config-injection sink. Keys
 * the facade itself set are kept: the facade is their authority and the caller
 * merges its own values over them afterwards.
 *
 * @param hostBackendConfig - The config the backend retained from a previous
 *   `initialize`; may be `undefined`.
 * @param facadeSetKeys - The facade-owned keys the facade itself set on this pass.
 * @returns A copy of the host config with unowned facade-owned keys removed.
 */
export function stripFacadeOwnedBackendConfig(
  hostBackendConfig: Record<string, unknown> | undefined,
  facadeSetKeys: ReadonlySet<string>
): Record<string, unknown> {
  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(hostBackendConfig ?? {})) {
    if (FACADE_OWNED_BACKEND_CONFIG_KEYS.has(key) && !facadeSetKeys.has(key)) {
      continue;
    }
    sanitized[key] = value;
  }
  return sanitized;
}

/** Built-in driver ids treated as "known" even when the deployment has not registered them. */
const GRAPH_BUILT_IN_DRIVER_IDS: readonly string[] = ["local", "mastra", "dagster"];

/**
 * @description Resolves the driver id a backend instance is registered under.
 * @summary Checks the global backend registry first and falls back to the supplied default id.
 * @param {GraphExecutionBackend} backend - The backend instance to identify.
 * @param {string} [fallback] - The driver id to use when the backend is not registered globally.
 * @returns {string | undefined} The resolved driver id, or the fallback when none applies.
 */
function graphDriverIdOfBackend(
  backend: GraphExecutionBackend,
  fallback?: string
): string | undefined {
  for (const entry of GraphExecutionBackendRegistry.list()) {
    if (entry.backend === backend) return entry.flavour;
  }
  return fallback;
}

/**
 * Configuration for the {@link GraphExecutionEngine}.
 */
export interface GraphExecutionEngineConfig {
  registry: GraphNodeExecutorRegistry;
  /**
   * Trusted backend kind catalogue. Defaults to the registry facade's
   * catalogue; required for the nine-stage document validation gate.
   */
  catalogue?: GraphNodeCatalogue;
  /** Optional pre-configured document validator (overrides catalogue/limits). */
  documentValidator?: GraphWorkflowDocumentValidator;
  /** Backend-enforced document resource limits (§4.8 stage 1). */
  documentLimits?: GraphWorkflowDocumentValidationLimits;
  /** Pluggable credential existence/authorization hook (§4.8 stage 8). */
  credentialAuthorizer?: GraphCredentialAuthorizer;
  /**
   * Whether workflow/node namespace authorization is enforced. Defaults to
   * `false`: auth is optional. The NestJS module auto-enables it when a
   * Keycloak auth handler is configured.
   */
  authEnabled?: boolean;
  /**
   * Namespace decomposition comparison policy. Defaults to `inherit`: a broader
   * department grant covers a narrower sub-department requirement.
   */
  authMatch?: GraphNamespaceMatchOptions;
  planner?: GraphExecutionPlanner;
  /**
   * Pluggable execution backend. Defaults to a fresh
   * {@link LocalGraphExecutionBackend} (the extracted reference interpreter);
   * remote/translated backends (Dagster, Mastra) are supplied here. The facade
   * still owns validation, resolution, auth, planning, event sequencing, and
   * observer dispatch for every backend.
   */
  backend?: GraphExecutionBackend;
  /**
   * Every enabled execution driver the host registered (SAA-4579). When the host
   * supplies more than one, a workflow's `@driver`/`@config` selection at run
   * admission routes to the matching backend. When omitted, only `backend` (and
   * the global registry) is routable, preserving the single-backend behaviour.
   */
  drivers?: readonly GraphExecutionBackend[];
  /**
   * The deployment default driver id (`GRAPH_BACKEND_ENGINE`). Defaults to the
   * registry's current flavour, or `local`.
   */
  defaultEngineId?: GraphConfiguredDriverId;
  /**
   * Driver ids this deployment recognises but may not have registered (for
   * example a driver that can be enabled later). A requested id outside this set
   * fails with `GRAPH_DRIVER_UNKNOWN`; an in-set but unregistered id fails with
   * `GRAPH_DRIVER_UNAVAILABLE`.
   */
  knownDriverIds?: readonly string[];
  /** Timeout, in milliseconds, for one resolver evaluation (default 100). */
  executionResolverTimeoutMs?: number;
  /**
   * Workflow catalogue port used by the default {@link LocalGraphExecutionBackend}
   * to back the engine-agnostic `listWorkflows`/`getWorkflow` seam. Hosts pass
   * their `GraphWorkflowService` here; remote backends surface their own
   * catalogue through the optional {@link GraphExecutionBackend} extension and
   * ignore this port.
   */
  workflowStore?: GraphBackendWorkflowStore;
  /**
   * Canonical workflow documents to seed into the active backend's own
   * catalogue at boot (the host's fixture registry). Each backend registers
   * them through its engine-dependent store so the per-engine catalogue
   * (`graph/engines/{engineId}/workflows`) serves them. The engine fails closed
   * with `GRAPH_BACKEND_SEED_NOT_SUPPORTED` when seeds are supplied but the
   * backend exposes no seed surface, so a host never silently loses its seeds.
   */
  seedWorkflows?: readonly GraphWorkflowDocument[];
  /**
   * Decaf adapter backing cached/pinned value persistence. Defaults to the
   * globally configured adapter (`Adapter.current`); tests pass a `RamAdapter`
   * and production passes a durable adapter.
   */
  valueAdapter?: Adapter<any, any, any, any>;
  eventEmitter?: GraphExecutionEventEmitter;
  defaultOptions?: Partial<GraphExecutionOptions>;
  /**
   * Optional pluggable code sandbox evaluator for code-based conditions and
   * expression bindings (DECAF-32 §22.4). When absent, code conditions and
   * expression bindings throw `GRAPH_CODE_SANDBOX_NOT_CONFIGURED`.
   * Downstream projects (e.g. ALFRED) supply the actual VM sandbox
   * implementation.
   */
  codeSandboxEvaluator?: CodeSandboxEvaluator;
  /**
   * Storage for the bytes of binary workflow values. Node outputs carrying a
   * binary payload are written here and replaced by a reference at every
   * serialization boundary (events, run results, persisted runs, pins).
   * Defaults to a bounded in-memory store; pass `false` to keep binaries
   * inline (base64) end to end.
   */
  binaryStore?: GraphBinaryStore | false;
  /**
   * Optional callback invoked at the end of engine construction with the
   * fully-initialised engine instance. Use this to register executors that
   * need a back-reference to the engine (e.g. loop executors that execute
   * sub-workflows through the same engine).
   */
  onEngineCreated?: (
    engine: GraphExecutionEngine
  ) => void | Promise<void>;
  /**
   * Ctx-bound credential services every node kind resolves its credential
   * references through. The host supplies the undecorated integration
   * service instances booted with explicit configuration; node execution never
   * reads secrets from the Environment.
   */
  nodeCredentials?: GraphNodeCredentialServices;
}

/**
 * Runtime collaborators resolved by {@link GraphExecutionEngine.initialize}.
 */
export interface GraphExecutionEngineClient {
  /** Executor registry facade. */
  registry: GraphNodeExecutorRegistry;
  /** Trusted backend kind catalogue. */
  catalogue: GraphNodeCatalogue;
  /** Topological planner. */
  planner: GraphExecutionPlanner;
  /** Pluggable execution backend (local by default). */
  backend: GraphExecutionBackend;
  /** Every enabled driver keyed by driver id, for admission routing. */
  drivers: ReadonlyMap<string, GraphExecutionBackend>;
  /** The deployment default driver id. */
  defaultEngineId: string;
  /** Admission-time driver router. */
  driverRouter: GraphDriverRouter;
  /** Decaf adapter backing cached/pinned value persistence. */
  valueAdapter: Adapter<any, any, any, any>;
  /** Engine event emitter. */
  eventEmitter: GraphExecutionEventEmitter;
  /** Nine-stage document validator. */
  documentValidator: GraphWorkflowDocumentValidator;
  /** Workflow/node namespace + role authorizer. */
  authValidator: GraphAuthValidator;
  /** Optional pluggable code sandbox evaluator. */
  codeSandboxEvaluator?: CodeSandboxEvaluator;
  /** Ctx-bound credential resolver, when the host configured credential services. */
  nodeCredentials?: GraphNodeCredentialResolver;
}

/**
 * Reference graph execution engine.
 *
 * Executes a canonical {@link GraphWorkflowDocument} by:
 * 1. Validating it through the nine-stage gate and resolving it against the
 *    backend catalogue (§4.8).
 * 2. Planning the resolved workflow into topological layers (§4.9).
 * 3. Seeding workflow inputs into the value store.
 * 4. Executing nodes layer-by-layer with configurable concurrency, honouring
 *    disabled-node semantics.
 * 5. Building node inputs from routed edges, literal bindings, allowed
 *    expressions, and manifest defaults; keeping configuration (parameters,
 *    credentials) separate from input data.
 * 6. Validating executor outputs against the effective output manifest.
 * 7. Routing values along data edges.
 * 8. Emitting structured events through Decaf's Observable pipeline.
 * 9. Returning a complete {@link GraphExecutionResult}.
 */
export class GraphExecutionEngine
  extends ClientBasedService<
    GraphExecutionEngineClient,
    GraphExecutionEngineConfig
  >
{
  constructor() {
    super();
  }

  /**
   * Resolves the engine's configuration and runtime collaborators.
   *
   * `Service.boot` may call this with only a decaf `Context`; an explicit
   * `initialize(config)` is required before the engine can execute.
   *
   * The active backend is (re-)initialized with the facade-owned collaborators
   * merged over any host config the backend already retains
   * (`GraphExecutionBackend.config`). Facade-owned keys win on collision, so a
   * host `backend.initialize({ mastra, stepHandlers, ... })` performed before
   * `engine.boot` survives this pass instead of being dropped.
   *
   * @param args - The engine config, optionally followed by a decaf `Context`.
   * @returns The resolved config and runtime client bundle.
   */
  override async initialize(
    ...args: ContextualArgs<any>
  ): Promise<{
    config: GraphExecutionEngineConfig;
    client: GraphExecutionEngineClient;
  }> {
    const config = args[0] as GraphExecutionEngineConfig;
    if (!config || typeof config !== "object" || !config.registry) {
      this._config = undefined;
      this._client = undefined;
      return { config: undefined as never, client: undefined as never };
    }
    const catalogue = config.catalogue ?? config.registry.catalog;
    const valueAdapter = config.valueAdapter ?? Adapter.current;
    if (!valueAdapter) {
      throw new GraphExecutionError(
        "GraphExecutionEngine requires a Decaf adapter for cached/pinned values: pass `valueAdapter` or configure one via `Adapter.setCurrent(...)`",
        "GRAPH_VALUE_ADAPTER_MISSING"
      );
    }
    const backend: GraphExecutionBackend =
      config.backend ??
      GraphExecutionBackendRegistry.current ??
      new LocalGraphExecutionBackend();
    if (backend.documentValidation === "deployment" && backend.local) {
      throw new GraphExecutionError(
        "A local execution backend cannot declare deployment document validation: deployment projection relaxes catalogue kind resolution and must stay bound to the remote backend that owns the authoritative deployment artifact",
        "GRAPH_DEPLOYMENT_PROJECTION_REQUIRES_REMOTE_BACKEND"
      );
    }
    this.binaryStoreConfig = config.binaryStore;
    this.resolvedBinaryStore = undefined;

    // Build the routable driver set: every globally registered backend, the
    // default backend under its inferred id, and any host-supplied `drivers`.
    const driverBackends = new Map<string, GraphExecutionBackend>();
    for (const entry of GraphExecutionBackendRegistry.list()) {
      driverBackends.set(entry.flavour, entry.backend);
    }
    const defaultEngineId =
      config.defaultEngineId ??
      graphDriverIdOfBackend(
        backend,
        config.defaultEngineId ?? GraphExecutionBackendRegistry.currentFlavour
      ) ??
      GRAPH_LOCAL_EXECUTION_BACKEND;
    driverBackends.set(defaultEngineId, backend);
    for (const driver of config.drivers ?? []) {
      const flavour = graphDriverIdOfBackend(driver, undefined);
      if (flavour) driverBackends.set(flavour, driver);
    }
    const knownDriverIds = new Set<string>([
      ...GRAPH_BUILT_IN_DRIVER_IDS,
      ...driverBackends.keys(),
      ...(config.knownDriverIds ?? []),
    ]);
    const driverRouter = new GraphDriverRouter({
      backends: driverBackends,
      defaultBackend: backend,
      defaultEngineId,
      knownDriverIds,
    });

    const client: GraphExecutionEngineClient = {
      registry: config.registry,
      catalogue,
      planner: config.planner ?? new GraphExecutionPlanner(),
      backend,
      drivers: driverBackends,
      defaultEngineId,
      driverRouter,
      valueAdapter,
      eventEmitter: config.eventEmitter ?? new GraphExecutionEventEmitter(),
      documentValidator:
        config.documentValidator ??
        new GraphWorkflowDocumentValidator({
          catalogue,
          limits: config.documentLimits,
          credentialAuthorizer: config.credentialAuthorizer,
          deploymentProjection: backend.documentValidation === "deployment",
        }),
      authValidator: new GraphAuthValidator({
        enabled: config.authEnabled === true,
        ...(config.authMatch ? { match: config.authMatch } : {}),
      }),
      ...(config.codeSandboxEvaluator
        ? { codeSandboxEvaluator: config.codeSandboxEvaluator }
        : {}),
      ...(config.nodeCredentials
        ? {
            nodeCredentials: new GraphNodeCredentialResolver(
              config.nodeCredentials
            ),
          }
        : {}),
    };
    // Register the node kinds owned by this engine's backend (SAA-1545 §2.1).
    // The general catalogue deliberately omits Mastra declarations; the Mastra
    // backend contributes them through its own registration hook, so the
    // engine facade never imports the Mastra node surface itself.
    const routableDrivers = new Set<GraphExecutionBackend>([
      backend,
      ...(config.drivers ?? []),
    ]);
    const multiDriver = routableDrivers.size > 1;
    // Register every routable driver's kinds into the shared catalogue. With a
    // single backend the historical behaviour is preserved (its unsupported
    // kinds are removed); with multiple drivers the catalogue is the union and
    // the admission router gates per selected backend instead, so one driver's
    // registrations never make an ineligible document pass.
    for (const driver of routableDrivers) {
      for (const registration of driver.nodeRegistrations?.() ?? []) {
        catalogue.register(registration, { replace: true });
      }
    }
    if (!multiDriver) {
      for (const kind of backend.unsupportedNodeKinds?.() ?? []) {
        if (catalogue.has(kind)) catalogue.unregister(kind);
      }
    }

    this._config = config;
    this._client = client;
    // Preserve any host-supplied backend configuration. A host may configure the
    // backend directly (e.g. `backend.initialize({ mastra, stepHandlers })`)
    // before booting the engine; this initialize pass must not silently drop that
    // wiring. Merge the backend's retained config under the facade-owned keys so a
    // host key survives unless the facade owns the same key. Facade-owned keys win
    // on collision (`engine`, `valueAdapter`, `codeSandboxEvaluator`,
    // `workflowStore`): the facade is the authority for the collaborators it
    // owns, and a backend that already re-wired them itself is simply refreshed.
    //
    // Fail closed on facade-owned keys the facade did NOT itself set: strip them
    // from the retained config before merging. A backend whose `config` getter
    // derives from lower-trust input must not be able to inject a collaborator the
    // facade owns just because this engine config omitted it (C2,
    // defense-in-depth under Complete Mediation / Secure Defaults).
    const facadeSetKeys = new Set<string>(["engine", "valueAdapter"]);
    if (config.codeSandboxEvaluator) {
      facadeSetKeys.add("codeSandboxEvaluator");
    }
    if (config.workflowStore) {
      facadeSetKeys.add("workflowStore");
    }
    const hostBackendConfig = stripFacadeOwnedBackendConfig(
      backend.config,
      facadeSetKeys
    );
    await backend.initialize({
      ...hostBackendConfig,
      valueAdapter,
      ...(config.codeSandboxEvaluator
        ? { codeSandboxEvaluator: config.codeSandboxEvaluator }
        : {}),
      ...(config.workflowStore
        ? { workflowStore: config.workflowStore }
        : {}),
      engine: this,
    });
    // Initialize every additional routable driver with the same facade-owned
    // collaborators so an admission-routed run finds a ready backend.
    for (const driver of config.drivers ?? []) {
      if (driver === backend) continue;
      const driverHostConfig = stripFacadeOwnedBackendConfig(
        driver.config,
        facadeSetKeys
      );
      await driver.initialize({
        ...driverHostConfig,
        valueAdapter,
        ...(config.codeSandboxEvaluator
          ? { codeSandboxEvaluator: config.codeSandboxEvaluator }
          : {}),
        ...(config.workflowStore ? { workflowStore: config.workflowStore } : {}),
        engine: this,
      });
    }
    if (config.seedWorkflows && config.seedWorkflows.length > 0) {
      const seed = backend.seedWorkflows;
      if (typeof seed !== "function") {
        throw new GraphExecutionError(
          `Graph execution backend '${
            backend.constructor?.name ?? "GraphExecutionBackend"
          }' does not support workflow seeding`,
          "GRAPH_BACKEND_SEED_NOT_SUPPORTED",
          { backend: backend.constructor?.name ?? "GraphExecutionBackend" }
        );
      }
      await seed.call(backend, config.seedWorkflows, ...args.slice(1));
    }
    await config.onEngineCreated?.(this);
    // A host hook may (re-)register built-in kinds; the backend's blacklist is
    // applied last so it always holds.
    for (const kind of backend.unsupportedNodeKinds?.() ?? []) {
      if (catalogue.has(kind)) catalogue.unregister(kind);
    }
    return { config, client };
  }

  /** Pluggable code sandbox evaluator (§22.4); may be undefined. */
  get codeSandboxEvaluator(): CodeSandboxEvaluator | undefined {
    return this.client.codeSandboxEvaluator;
  }

  /**
   * The ctx-bound credential resolver configured by the host.
   *
   * Nodes resolve credential references only through this resolver, which
   * forwards the execution context to the namespaced `CredentialService` and
   * the model/filesystem secret services, so RLS scoping is enforced.
   */
  get nodeCredentials(): GraphNodeCredentialResolver | undefined {
    return this.client.nodeCredentials;
  }

  /** The configured `binaryStore` option, captured at initialization. */
  private binaryStoreConfig?: GraphBinaryStore | false;
  /** Store backing {@linkcode GraphExecutionEngine.binaryStore}; `null` once resolved to "inline". */
  private resolvedBinaryStore?: GraphBinaryStore | null;

  /**
   * The store holding the bytes of binary workflow values, or `undefined`
   * when the engine was configured with `binaryStore: false` (inline mode).
   * Resolve a `GraphBinaryReference` found in a run result with
   * `engine.binaryStore?.read(reference.id)`.
   *
   * @returns The engine's binary store, when binaries are externalised.
   */
  get binaryStore(): GraphBinaryStore | undefined {
    if (this.resolvedBinaryStore === undefined) {
      const configured = this.binaryStoreConfig;
      this.resolvedBinaryStore =
        configured === false
          ? null
          : (configured ?? new InMemoryGraphBinaryStore());
    }
    return this.resolvedBinaryStore ?? undefined;
  }

  /** Nested run id → the top-level run that owns its binaries. */
  private readonly binaryRunIds = new Map<string, string>();

  /**
   * The run that owns a run's binaries: the top-level run for a nested
   * execution (a loop iteration, a sub-workflow), the run itself otherwise.
   * Binaries are recorded under that run, so the run binary endpoint serves a
   * nested pane's files and pruning the top-level run releases them.
   *
   * @param runId - Any run id of an execution in progress.
   * @returns The id of the run holding its binaries.
   */
  binaryRunIdOf(runId: string): string {
    return this.binaryRunIds.get(runId) ?? runId;
  }

  /** Lazily-bound data-table repository backing {@linkcode GraphExecutionEngine.dataTableStore}. */
  private dataTableRepository?: GraphDataTableRepository;
  /** Registry instance backing {@linkcode GraphExecutionEngine.webhookResponses}. */
  private readonly webhookResponseRegistry = new GraphWebhookResponseRegistry();
  /**
   * Per-document execution preparation cache (validation result + plan), keyed
   * by the exact document object the caller submitted. It is content-checked
   * on every use with a stable fingerprint, so mutating the object between runs
   * invalidates it, and catalogue revisions invalidate it when a node kind,
   * manifest, or executor changes. Using object identity keeps the cached plan
   * bound to the same document instance, so `context.document` identity is
   * preserved. Skipped entirely when a `credentialAuthorizer` hook is
   * configured, because that hook must be consulted on every run.
   */
  private readonly preparationCache = new WeakMap<
    GraphWorkflowDocument,
    {
      fingerprint: string;
      catalogueRevision: number;
      plan: GraphExecutionPlan;
    }
  >();
  /** Sub-workflow depth of each in-flight run, used by the depth guard. */
  private readonly runSubWorkflowDepth = new Map<string, number>();
  /** Root run id of each in-flight run, used by the child-run budget. */
  private readonly runRootId = new Map<string, string>();
  /** Sub-workflow child-run count per root run. */
  private readonly rootChildRunCounts = new Map<string, number>();
  /** Resolved execution selection of each in-flight run, for loop-body inheritance. */
  private readonly runExecutions = new Map<
    string,
    {
      selection?: GraphExecutionSelection;
      requestedEngineId: GraphConfiguredDriverId;
      effectiveEngineId: GraphConfiguredDriverId;
      source: GraphExecutionSelection["source"];
      fallbackUsed: boolean;
      nativeFeatures?: GraphNativeDriverFeatures;
      concurrency?: number;
    }
  >();

  /**
   * Cross-run data-table persistence for the `core.data.dataTable` kind.
   *
   * The repository is created lazily on first access and bound to the
   * engine's value adapter via `createGraphDataTableRepository`, so data-table
   * rows live in the same adapter (and flavour behaviour) as workflow values
   * but survive their originating run. Data-table nodes resolve the store
   * through `context.engine?.dataTableStore` and fail closed with
   * `GRAPH_ENGINE_NOT_AVAILABLE` when the engine is absent.
   *
   * @returns The data-table repository for this engine.
   */
  get dataTableStore(): GraphDataTableRepository {
    if (!this.dataTableRepository) {
      this.dataTableRepository = createGraphDataTableRepository(this.valueAdapter);
    }
    return this.dataTableRepository;
  }

  /**
   * Run-keyed webhook response correlation for the `core.io.respondToWebhook`
   * kind.
   *
   * One registry instance is owned per engine for its lifetime: a
   * webhook-triggered run awaits `register(runId, timeoutMs)` while the
   * Respond to Webhook node resolves it through
   * `deliver(context.runId, response)`. Consumers treat `webhookResponses` as
   * the engine-owned correlation point rather than building their own.
   *
   * @returns The engine's webhook response registry.
   */
  get webhookResponses(): GraphWebhookResponseRegistry {
    return this.webhookResponseRegistry;
  }

  private get emitter(): GraphExecutionEventEmitter {
    return this.client.eventEmitter;
  }

  private get planner(): GraphExecutionPlanner {
    return this.client.planner;
  }

  private get valueAdapter(): Adapter<any, any, any, any> {
    return this.client.valueAdapter;
  }

  private get defaultOptions(): Partial<GraphExecutionOptions> {
    return this.config.defaultOptions ?? {};
  }

  private get documentValidator(): GraphWorkflowDocumentValidator {
    return this.client.documentValidator;
  }

  /**
   * Runs the engine's own document validation gate without planning or
   * executing the workflow.
   *
   * This is the same nine-stage validator the run path applies, so a caller
   * (for example the workflow controller's validate endpoint) accepts and
   * rejects exactly what a launch of the same document would (SAA-1357 D2).
   * The resolved workflow is not returned; only the structural validation
   * result is.
   *
   * @param document - The canonical workflow document to validate.
   * @param args - Optional contextual arguments supplying the operation context.
   * @returns The validation result with `valid` and the accumulated `issues`.
   */
  async validateWorkflowDocument(
    document: GraphWorkflowDocument,
    ...args: MaybeContextualArg<Context>
  ): Promise<GraphWorkflowValidationResult> {
    const { ctx } = (await this.logCtx(args, "validateWorkflowDocument", true)).for(
      this.validateWorkflowDocument
    );
    return this.documentValidator.validate(document, 0, ctx);
  }

  /**
   * Registers an observer on the engine's event pipeline.
   *
   * @param observer - The observer to register.
   * @returns An unsubscribe function that removes the observer.
   */
  override observe(observer: GraphExecutionObserver): () => void {
    return this.emitter.observe(observer);
  }

  /**
   * Unregisters an observer from the engine's event pipeline.
   *
   * @param observer - The observer to remove.
   */
  override unObserve(observer: GraphExecutionObserver): void {
    this.emitter.unObserve(observer);
  }

  /**
   * Dispatches an event to all registered observers.
   *
   * @param event - The event to distribute.
   */
  async dispatchEvent(event: GraphExecutionEvent): Promise<void> {
    await this.emitter.updateObservers(event);
  }

  /**
   * Executes a canonical workflow document with the given inputs and options.
   *
   * Resolution happens internally (DECAF-50 §4.9): the document is validated
   * through the nine-stage gate and resolved against the backend catalogue
   * before planning. Decorated `GraphWorkflowDefinition` objects are NOT
   * accepted — compile them with the §4.18 transition compiler first.
   *
   * @param document - The canonical workflow document to execute.
   * @param inputs - Workflow input values keyed by input port id.
   * @param options - Optional execution overrides (merged over the defaults).
   * @returns The complete execution result, including a `runId`, per-node
   *   results, and workflow outputs (or the failure payload).
   * @throws {GraphDocumentValidationError} when the document fails the
   *   nine-stage validation gate (carries every structured issue).
   */
  async execute(
    submitted: GraphWorkflowDocument,
    inputs: GraphExecutionValues = {},
    options: GraphExecutionOptions = {},
    ...args: MaybeContextualArg<Context>
  ): Promise<GraphExecutionResult> {
    // A document may arrive with loop bodies drawn on the canvas (chained
    // from the loop's body-entry port back into its `loop` port). The engine
    // runs the canonical form, where each body is a nested document.
    const document = graphNestLoopBodies(submitted).document;
    const { log, ctx } = (await this.logCtx(args, "execute", true)).for(this.execute);
    log.debug(`Executing workflow '${document.id || document.name}'`);
    const opts = this.mergeOptions(options);
    this.assertNotAborted(opts);
    // Resolve the authenticated principal from the run context (bound by the host
    // AuthHandler) and/or the explicit option, and bind its app parameters onto
    // the run metadata so `ctx.logger` carries them for the whole run.
    const auth = mergeGraphAuthData(graphAuthDataOf(ctx), opts.auth);
    opts.auth = auth;
    opts.metadata = { ...(opts.metadata ?? {}), ...auth };
    const runId = opts.runId ?? this.generateRunId();
    // Propagate the resolved run id onto the options so every backend
    // (including remote/translated backends that never see the local frame)
    // receives the authoritative run id.
    opts.runId = runId;
    const path = opts.path ?? [];

    // ------------------------------------------------------------------
    // Admission: resolve the per-workflow driver exactly once, before the run
    // starts, then route to the selected registered backend. A workflow with no
    // execution selection keeps using the deployment default backend unchanged.
    // ------------------------------------------------------------------
    const requestedOverride = options.driver;
    const parentExecution =
      options.inheritParentExecution === true && opts.parentRunId
        ? this.runExecutions.get(opts.parentRunId)
        : undefined;
    const inheritedExecution = parentExecution !== undefined;
    const hasExecutionSelection =
      document.settings?.["execution"] !== undefined ||
      requestedOverride !== undefined;
    let executionSelection: GraphExecutionSelection | undefined;
    let selectedBackend = this.client.backend;
    let effectiveEngineId = this.client.defaultEngineId;
    let requestedEngineId = this.client.defaultEngineId;
    let driverFallbackUsed = false;
    let driverSource: GraphExecutionSelection["source"] = "deployment";
    if (parentExecution) {
      executionSelection = parentExecution.selection;
      const routing = this.client.driverRouter.route(
        document,
        executionSelection
      );
      selectedBackend = routing.backend;
      effectiveEngineId = routing.effectiveEngineId;
      requestedEngineId = routing.requestedEngineId;
      driverFallbackUsed = routing.fallbackUsed;
      driverSource = parentExecution.source;
      opts.nativeFeatures = parentExecution.nativeFeatures;
      if (
        parentExecution.concurrency !== undefined &&
        opts.concurrency === undefined
      ) {
        opts.concurrency = parentExecution.concurrency;
      }
    } else if (hasExecutionSelection) {
      executionSelection = await resolveGraphExecution({
        document,
        workflowId: document.id || document.name,
        runId,
        ...(requestedOverride !== undefined ? { overrideDriver: requestedOverride } : {}),
        deploymentDefault: this.client.defaultEngineId,
        env: typeof process !== "undefined" ? process.env : {},
        ...(this.config?.executionResolverTimeoutMs !== undefined
          ? { timeoutMs: this.config.executionResolverTimeoutMs }
          : {}),
      });
      const routing = this.client.driverRouter.route(document, executionSelection);
      selectedBackend = routing.backend;
      effectiveEngineId = routing.effectiveEngineId;
      requestedEngineId = routing.requestedEngineId;
      driverFallbackUsed = routing.fallbackUsed;
      driverSource = executionSelection.source;
      opts.nativeFeatures = executionSelection.nativeFeatures;
      if (executionSelection.concurrency !== undefined && opts.concurrency === undefined) {
        opts.concurrency = executionSelection.concurrency;
      }
    }
    if (opts.concurrency === undefined) {
      opts.concurrency =
        opts.nativeFeatures?.scheduler.concurrency ?? GRAPH_DEFAULT_CONCURRENCY;
    }
    // Record the requested/effective driver and source on the run.
    opts.metadata = {
      ...(opts.metadata ?? {}),
      execution: {
        requestedEngineId,
        effectiveEngineId,
        source: driverSource,
        profile: executionSelection?.profile,
        fallbackUsed: driverFallbackUsed,
      },
    };

    // Engine-requirement gate: the selected local driver never resolves or runs a
    // Mastra-owned kind. Checking the canonical document before catalogue
    // resolution keeps the rejection typed even though the general catalogue
    // deliberately does not carry Mastra node declarations.
    if (selectedBackend.local) {
      const gated = document.nodes.find((node) =>
        graphNodeRequiresMastraEngine(node.kind)
      );
      if (gated) {
        throw new GraphExecutionError(
          `Node '${gated.id}' of kind '${gated.kind}' requires the mastra engine, which the local backend does not provide`,
          GRAPH_LOCAL_UNSUPPORTED_NODE_KIND,
          { nodeId: gated.id, kind: gated.kind, backend: "local" }
        );
      }
    }

    this.enterExecutionBudget(runId, opts);
    if (opts.parentRunId) {
      this.binaryRunIds.set(runId, this.binaryRunIdOf(opts.parentRunId));
    }
    try {
    this.runExecutions.set(runId, {
      ...(executionSelection ? { selection: executionSelection } : {}),
      requestedEngineId,
      effectiveEngineId,
      source: driverSource,
      fallbackUsed: driverFallbackUsed,
      ...(opts.nativeFeatures
        ? { nativeFeatures: opts.nativeFeatures }
        : {}),
      ...(opts.concurrency !== undefined
        ? { concurrency: opts.concurrency }
        : {}),
    });
    const eventFactory = new GraphExecutionEventFactory();
    const valueStore = createGraphValueRepository(this.valueAdapter);
    valueStore.seedWorkflowInputs(
      this.withWorkflowInputDefaults(document, inputs)
    );

    const sink = new GraphEngineEventSink(this.emitter, eventFactory, {
      runId,
      parentRunId: opts.parentRunId,
      workflowId: document.id || document.name,
      path,
      engine: this,
      ...(this.codeSandboxEvaluator
        ? { codeSandboxEvaluator: this.codeSandboxEvaluator }
        : {}),
    });

    // Record the admission decision in one event (plus a fallback event and one
    // ignored-config event per ignored C2 key). Terminal/graph events stay on.
    // A loop body inherits its parent selection instead of being admitted, so
    // it emits no admission events of its own.
    if (!inheritedExecution && hasExecutionSelection) {
      await sink.emit({
        type: GraphExecutionEventType.DRIVER_SELECTED,
        status: GraphExecutionStatus.PLANNING,
        payload: {
          requestedEngineId,
          effectiveEngineId,
          source: driverSource,
          ...(executionSelection?.profile
            ? { profile: executionSelection.profile }
            : {}),
        },
      });
    }
    if (!inheritedExecution && driverFallbackUsed) {
      await sink.emit({
        type: GraphExecutionEventType.DRIVER_FALLBACK_USED,
        status: GraphExecutionStatus.PLANNING,
        payload: { requestedEngineId, effectiveEngineId },
      });
    }
    for (const key of inheritedExecution
      ? []
      : executionSelection?.ignoredKeys ?? []) {
      await sink.emit({
        type: GraphExecutionEventType.CONFIG_IGNORED,
        status: GraphExecutionStatus.PLANNING,
        payload: { key, reason: "unsupported-config-key" },
      });
    }

    // ------------------------------------------------------------------
    // Validation + resolution (nine-stage gate, §4.8) — internal.
    // ------------------------------------------------------------------
    await sink.emit({
      type: GraphExecutionEventType.VALIDATION_STARTED,
      status: GraphExecutionStatus.PLANNING,
    });

    // Re-validating and re-planning an unchanged document on every run is the
    // largest avoidable per-run cost for repeated executions of the same
    // document object (loop bodies, warm workflows, benchmarks). The cache is
    // keyed by object identity and re-checked by content fingerprint and
    // catalogue revision, so a mutation or a registration change invalidates
    // it. It is disabled when a credential authorizer is configured, because
    // that hook must run per execution. The validation/planning events are
    // still emitted on a hit with identical payloads, so the event contract and
    // run lifecycle are unchanged.
    const cacheable = !this.config?.credentialAuthorizer;
    const catalogueRevision = this.client.catalogue.revision;
    const fingerprint = cacheable
      ? graphRunDocumentFingerprint(document)
      : "";
    const cached = cacheable ? this.preparationCache.get(document) : undefined;

    let plan: GraphExecutionPlan;
    if (
      cached &&
      cached.catalogueRevision === catalogueRevision &&
      cached.fingerprint === fingerprint
    ) {
      plan = cached.plan;
      await sink.emit({
        type: GraphExecutionEventType.VALIDATION_COMPLETED,
        status: GraphExecutionStatus.PLANNING,
        payload: { issues: 0 },
      });
    } else {
      const validation = await this.documentValidator.validate(document, 0, ctx);

      if (!validation.valid || !validation.resolved) {
        await sink.emit({
          type: GraphExecutionEventType.VALIDATION_FAILED,
          status: GraphExecutionStatus.FAILED,
          payload: { issues: validation.issues },
        });
        throw new GraphDocumentValidationError(
          `Graph workflow document '${document.id}' failed validation with ${validation.issues.length} issue(s)`,
          validation.issues
        );
      }

      await sink.emit({
        type: GraphExecutionEventType.VALIDATION_COMPLETED,
        status: GraphExecutionStatus.PLANNING,
        payload: { issues: validation.issues.length },
      });

      plan = await this.planner.plan(validation.resolved);
      if (cacheable) {
        this.preparationCache.set(document, {
          fingerprint,
          catalogueRevision,
          plan,
        });
      }
    }

    this.assertNotAborted(opts);

    // Authorize the full workflow AND every planned node against the
    // authenticated principal before any node executes. A workflow/node that
    // declares namespaces fails closed when the principal holds none of them.
    this.client.authValidator.validate(document, plan, auth, log);
    log.debug(
      `Authorized workflow '${document.id || document.name}' for user ${
        auth.user ?? "anonymous"
      }`
    );

    // SAA-193 C1: fail closed before delegating a code-mode workflow to a
    // non-local backend. A remote/translated backend can only run code-mode
    // surfaces when it declares `codeMode: "hostSide"` AND the facade has a
    // configured sandbox evaluator; otherwise the run is rejected here, before
    // any remote launch.
    this.assertCodeModeSupported(document, selectedBackend);

    const frame = new GraphExecutionFrame(
      runId,
      plan,
      valueStore,
      eventFactory
    );
    sink.bindFrame(frame);

    await sink.emit({
      type: GraphExecutionEventType.WORKFLOW_STARTED,
      runId,
      parentRunId: opts.parentRunId,
      workflowId: plan.workflowId,
      path,
      status: GraphExecutionStatus.RUNNING,
      payload: { inputs },
    });

    await sink.emit({
      type: GraphExecutionEventType.WORKFLOW_PLANNED,
      runId,
      parentRunId: opts.parentRunId,
      workflowId: plan.workflowId,
      path,
      status: GraphExecutionStatus.PLANNING,
      payload: { layers: plan.layers.length, nodes: plan.nodes.length },
    });

    return await selectedBackend.execute(
      { document, plan, inputs, options: opts, events: sink },
      ...args
    );
    } finally {
      this.releaseExecutionBudget(runId);
      this.binaryRunIds.delete(runId);
      this.runExecutions.delete(runId);
    }
  }

  /**
   * Executes a single-node/subgraph "Test step" (SAA-2595 / P1-06, UI1).
   *
   * The source document is validated through the same nine-stage gate as a
   * normal run, then an isolated synthetic document containing only the target
   * nodes is built: edges inside the selection are preserved, every incoming
   * data edge is turned into a boundary input seeded from the caller's
   * `upstream`/`inputs`/`nodeInputs` data, and every outgoing data edge becomes
   * a Test-step output. The synthetic document then runs through
   * {@link execute}, so local/Mastra backends, planning, events, abort handling
   * and loop/sub-workflow budgets are identical to a full run. The caller's
   * document is never mutated, pinned, cached, or persisted.
   *
   * @param request - The target selection, injected upstream data, and budget.
   * @param args - Optional decaf contextual arguments (principal/context).
   * @returns The execution result plus Test-step selection/budget accounting.
   * @throws {GraphExecutionError} `GRAPH_NODE_NOT_FOUND` for an unknown target
   *   node, `GRAPH_DOCUMENT_VALIDATION_ERROR` for an invalid request/selection,
   *   or `GRAPH_RUN_TIMEOUT` when the wall-clock budget is exhausted.
   * @throws {GraphDocumentValidationError} when the source document (or its
   *   isolated projection) fails the validation gate.
   */
  async executeTestStep(
    request: GraphTestStepExecutionRequest,
    ...args: MaybeContextualArg<Context>
  ): Promise<GraphTestStepExecutionResult> {
    const { log, ctx } = (
      await this.logCtx(args, "executeTestStep", true)
    ).for(this.executeTestStep);
    if (!request || typeof request !== "object" || Array.isArray(request)) {
      throw new GraphExecutionError(
        "Graph test step request must be an object carrying a target selection",
        "GRAPH_DOCUMENT_VALIDATION_ERROR"
      );
    }
    if (!isGraphTestStepTarget(request.target)) {
      throw new GraphExecutionError(
        "Graph test step request must select a non-empty, duplicate-free list of target node ids",
        "GRAPH_DOCUMENT_VALIDATION_ERROR"
      );
    }
    const targetNodeIds = request.target.nodeIds;
    const hasWorkflow = request.workflow !== undefined;
    const hasWorkflowId = request.workflowId !== undefined;
    if (hasWorkflow === hasWorkflowId) {
      throw new GraphExecutionError(
        "Graph test step request must supply either an inline workflow document or a saved workflowId, not both",
        "GRAPH_DOCUMENT_VALIDATION_ERROR"
      );
    }
    for (const [label, value] of [
      ["upstream", request.upstream],
      ["inputs", request.inputs],
      ["nodeInputs", request.nodeInputs],
    ] as const) {
      if (value !== undefined && !isGraphJsonSafeValue(value)) {
        throw new GraphExecutionError(
          `Graph test step ${label} must be JSON-safe`,
          "GRAPH_DOCUMENT_VALIDATION_ERROR"
        );
      }
    }

    const submitted =
      request.workflow ??
      (await this.getWorkflow(request.workflowId as string, ...args));
    if (!isGraphWorkflowDocumentShape(submitted)) {
      throw new GraphExecutionError(
        "Graph test step request carries a payload that is not a canonical GraphWorkflowDocument",
        "GRAPH_DOCUMENT_VALIDATION_ERROR"
      );
    }
    // Canvas-authored loop bodies may arrive chained from the loop's body-entry
    // port; normalize to the canonical nested form exactly like `execute` does.
    const source = graphNestLoopBodies(submitted).document;
    log.debug(
      `Executing graph test step on '${source.id}' for ${new Set(targetNodeIds).size} node(s)`
    );

    const validation = await this.documentValidator.validate(source, 0, ctx);
    if (!validation.valid || !validation.resolved) {
      throw new GraphDocumentValidationError(
        `Graph workflow document '${source.id}' failed validation with ${validation.issues.length} issue(s)`,
        validation.issues
      );
    }

    const { maxNodes, maxDurationMs } = resolveGraphTestStepBudget(
      request.budget
    );
    if (new Set(targetNodeIds).size > maxNodes) {
      throw new GraphExecutionError(
        `Graph test step selection of ${new Set(targetNodeIds).size} node(s) exceeds the budget of ${maxNodes}`,
        "GRAPH_DOCUMENT_VALIDATION_ERROR",
        { workflowId: source.id, maxNodes }
      );
    }

    const scope = buildGraphTestStepScope(source, validation.resolved, request);
    const runId = this.generateRunId();
    // A unique synthetic id keeps the Mastra translated-catalogue entry and the
    // pin/cache key space for the source workflow untouched (no document or pin
    // mutation from a debug-only execution).
    scope.document.id = `${source.id}::test-step::${runId}`;
    scope.document.name = `${source.name} (test step)`;

    let timedOut = false;
    const controller = new AbortController();
    const forwardAbort = (): void => controller.abort();
    if (request.abortSignal) {
      if (request.abortSignal.aborted) controller.abort();
      else
        request.abortSignal.addEventListener("abort", forwardAbort, {
          once: true,
        });
    }
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, maxDurationMs);
    timer.unref?.();

    const budgetError = (): GraphExecutionError =>
      new GraphExecutionError(
        `Graph test step '${source.id}' exceeded its ${maxDurationMs}ms budget`,
        "GRAPH_RUN_TIMEOUT",
        { runId, workflowId: source.id, maxDurationMs }
      );

    const options: GraphExecutionOptions = {
      runId,
      usePinnedValues: false,
      ...(request.concurrency !== undefined
        ? { concurrency: request.concurrency }
        : {}),
      metadata: {
        ...(request.metadata ?? {}),
        testStep: true,
        testStepSourceWorkflowId: source.id,
      },
      abortSignal: controller.signal,
    };

    const startedMs = Date.now();
    try {
      let result: GraphExecutionResult;
      try {
        result = await this.execute(
          scope.document,
          scope.inputs,
          options,
          ...args
        );
      } catch (error) {
        if (timedOut) throw budgetError();
        throw error;
      }
      if (timedOut) throw budgetError();
      return {
        ...result,
        testStep: {
          sourceWorkflowId: source.id,
          targetNodeIds: scope.targetNodeIds,
          nodesSelected: scope.targetNodeIds.length,
          maxNodes,
          maxDurationMs,
          durationMs: Date.now() - startedMs,
          missingUpstream: scope.missingUpstream,
          injectedNodeIds: scope.injectedNodeIds,
        },
      };
    } finally {
      clearTimeout(timer);
      request.abortSignal?.removeEventListener("abort", forwardAbort);
    }
  }

  /**
   * The active pluggable execution backend. Exposed so the run lifecycle service
   * can delegate optional backend extensions (e.g. the SAA-196 resume extension)
   * without re-resolving the configured backend.
   */
  get backend(): GraphExecutionBackend {
    return this.client.backend;
  }

  /**
   * Effective capability metadata of the active backend. Hosts and servers read
   * this to surface what the current backend supports (code-mode handling and
   * workflow listing/lookup) without probing it, and an unsupported operation is
   * reported as `not_supported` rather than a silently empty result.
   */
  get backendCapabilities(): GraphBackendCapabilities {
    return resolveGraphBackendCapabilities(this.client.backend);
  }

  /**
   * Lists the workflows the active backend can surface, through the engine-agnostic
   * seam. Works identically for the default local backend (over its wired
   * workflow store) and any remote/translated backend that implements the
   * optional catalogue extension.
   *
   * @param args - Optional decaf contextual arguments forwarded to the backend.
   * @returns Workflow summaries.
   * @throws {GraphExecutionError} with `GRAPH_BACKEND_WORKFLOWS_NOT_SUPPORTED`
   *   when the active backend declares no listing support.
   */
  async listWorkflows(
    ...args: MaybeContextualArg<Context>
  ): Promise<GraphBackendWorkflowSummary[]> {
    const backend = this.client.backend;
    const capabilities = resolveGraphBackendCapabilities(backend);
    if (
      capabilities.workflows.list !== "supported" ||
      typeof backend.listWorkflows !== "function"
    ) {
      throw new GraphExecutionError(
        `Graph execution backend '${this.backendName}' does not support workflow listing`,
        "GRAPH_BACKEND_WORKFLOWS_NOT_SUPPORTED",
        { backend: this.backendName }
      );
    }
    return await backend.listWorkflows(...args);
  }

  /**
   * Looks up a single canonical workflow document through the active backend's
   * engine-agnostic catalogue seam. The default local backend reads it from its
   * wired workflow store; remote backends surface their own catalogue.
   *
   * @param workflowId - The canonical workflow id to read.
   * @param args - Optional decaf contextual arguments forwarded to the backend.
   * @returns The canonical workflow document.
   * @throws {GraphExecutionError} with `GRAPH_BACKEND_WORKFLOWS_NOT_SUPPORTED`
   *   when the active backend declares no lookup support.
   */
  async getWorkflow(
    workflowId: string,
    ...args: MaybeContextualArg<Context>
  ): Promise<GraphWorkflowDocument> {
    const backend = this.client.backend;
    const capabilities = resolveGraphBackendCapabilities(backend);
    if (
      capabilities.workflows.get !== "supported" ||
      typeof backend.getWorkflow !== "function"
    ) {
      throw new GraphExecutionError(
        `Graph execution backend '${this.backendName}' does not support workflow lookup`,
        "GRAPH_BACKEND_WORKFLOWS_NOT_SUPPORTED",
        { backend: this.backendName, workflowId }
      );
    }
    const document = await backend.getWorkflow(workflowId, ...args);
    this.assertWorkflowReadAccess(document, graphAuthOfContextualArgs(args));
    return document;
  }

  /**
   * Applies the engine's workflow-level read authorization to a document that
   * was resolved through the workflow catalogue seam.
   *
   * Ownership is enforced by the persistence store's own read path; this adds
   * the namespace/role check for the resolved document when graph auth is
   * enabled, so a sub-workflow lookup cannot read a namespace-scoped document
   * the caller is not entitled to.
   *
   * @param document - The resolved canonical workflow document.
   * @param auth - The caller's authenticated principal facts.
   * @param logger - Optional run-scoped logger for the denial audit line.
   * @throws {ForbiddenError} when the document's workflow-level namespace/role
   *   requirements are not granted.
   */
  assertWorkflowReadAccess(
    document: GraphWorkflowDocument,
    auth: ReturnType<typeof graphAuthDataOf>,
    logger?: Parameters<GraphAuthValidator["validateWorkflowRead"]>[2]
  ): void {
    this.client.authValidator.validateWorkflowRead(document, auth, logger);
  }

  /**
   * Lists the workflows a *specific* registered backend can surface, resolved by
   * flavour. This is the flavour-scoped counterpart of {@link listWorkflows}: the
   * server exposes the engine catalogue per engine id, and every registered backend
   * is reached through the same engine-agnostic {@link GraphExecutionBackend}
   * listing seam with the same fail-closed capability gate and error code.
   *
   * @param flavour - The registered backend flavour (allowlisted engine id).
   * @param args - Optional decaf contextual arguments forwarded to the backend.
   * @returns Workflow summaries.
   * @throws {GraphExecutionError} with `GRAPH_EXECUTION_BACKEND_NOT_REGISTERED`
   *   for an unknown flavour, or `GRAPH_BACKEND_WORKFLOWS_NOT_SUPPORTED` when the
   *   backend declares no listing support.
   */
  async listEngineWorkflows(
    flavour: string,
    ...args: MaybeContextualArg<Context>
  ): Promise<GraphBackendWorkflowSummary[]> {
    const backend =
      GraphExecutionBackendRegistry.getOrFail<GraphExecutionBackend>(flavour);
    const capabilities = resolveGraphBackendCapabilities(backend);
    if (
      capabilities.workflows.list !== "supported" ||
      typeof backend.listWorkflows !== "function"
    ) {
      throw new GraphExecutionError(
        `Graph execution backend '${flavour}' does not support workflow listing`,
        "GRAPH_BACKEND_WORKFLOWS_NOT_SUPPORTED",
        { backend: flavour }
      );
    }
    return await backend.listWorkflows(...args);
  }

  /**
   * Looks up a single canonical workflow document on a *specific* registered
   * backend, resolved by flavour. Flavour-scoped counterpart of
   * {@link getWorkflow} with the same capability gate and error code.
   *
   * @param flavour - The registered backend flavour (allowlisted engine id).
   * @param workflowId - The canonical workflow id to read.
   * @param args - Optional decaf contextual arguments forwarded to the backend.
   * @returns The canonical workflow document.
   * @throws {GraphExecutionError} with `GRAPH_EXECUTION_BACKEND_NOT_REGISTERED`
   *   for an unknown flavour, or `GRAPH_BACKEND_WORKFLOWS_NOT_SUPPORTED` when the
   *   backend declares no lookup support.
   */
  async getEngineWorkflow(
    flavour: string,
    workflowId: string,
    ...args: MaybeContextualArg<Context>
  ): Promise<GraphWorkflowDocument> {
    const backend =
      GraphExecutionBackendRegistry.getOrFail<GraphExecutionBackend>(flavour);
    const capabilities = resolveGraphBackendCapabilities(backend);
    if (
      capabilities.workflows.get !== "supported" ||
      typeof backend.getWorkflow !== "function"
    ) {
      throw new GraphExecutionError(
        `Graph execution backend '${flavour}' does not support workflow lookup`,
        "GRAPH_BACKEND_WORKFLOWS_NOT_SUPPORTED",
        { backend: flavour, workflowId }
      );
    }
    const document = await backend.getWorkflow(workflowId, ...args);
    this.assertWorkflowReadAccess(document, graphAuthOfContextualArgs(args));
    return document;
  }

  /** Human-readable name of the active backend, for diagnostics. */
  private get backendName(): string {
    return this.client.backend.constructor?.name ?? "GraphExecutionBackend";
  }

  /**
   * SAA-193 C1 / SAA-1360 D7 fail-closed gate. A non-local backend must not
   * launch a workflow carrying an executable code-mode surface unless it
   * declares `codeMode: "hostSide"` and the facade has a configured sandbox
   * evaluator.
   *
   * The gate evaluates {@link detectGraphCodeModeBlockingSurfaces}, not the full
   * {@link detectGraphCodeModeSurfaces} inventory: `value-template` surfaces are
   * excluded because a value template is persisted declarative configuration
   * that a translated backend receives as inert JSON and never evaluates, so it
   * cannot execute code remotely. Code nodes, code conditions, and expression
   * bindings still block the launch, so a mixed document fails closed.
   *
   * Local backends are not gated: their code-mode surfaces fail naturally
   * through the existing per-surface `GRAPH_CODE_SANDBOX_NOT_CONFIGURED` path.
   *
   * @param {GraphWorkflowDocument} document - The canonical document being admitted.
   * @param {GraphExecutionBackend} backend - The backend selected by admission routing (which may differ from the deployment default).
   * @returns {void}
   */
  private assertCodeModeSupported(
    document: GraphWorkflowDocument,
    backend: GraphExecutionBackend
  ): void {
    if (backend.local) return;
    const surfaces = detectGraphCodeModeBlockingSurfaces(document);
    if (surfaces.length === 0) return;
    const backendName =
      backend.constructor?.name ?? "GraphExecutionBackend";
    if (backend.codeMode === "unsupported") {
      throw new GraphExecutionError(
        `Graph execution backend '${backendName}' does not support code-mode workflows`,
        "GRAPH_CODE_MODE_UNSUPPORTED_BACKEND",
        { backend: backendName, surfaces }
      );
    }
    if (!this.codeSandboxEvaluator) {
      throw new GraphExecutionError(
        "Code-mode workflows require a CodeSandboxEvaluator to be registered in GraphExecutionEngineConfig.codeSandboxEvaluator",
        "GRAPH_CODE_SANDBOX_NOT_CONFIGURED",
        { backend: backendName, surfaces }
      );
    }
  }

  /**
   * Pins a node and its upstream dependencies after a completed run.
   *
   * Delegates to {@link GraphPinningService}. The plan and result must come
   * from a prior successful execution of the same workflow.
   */
  async pinNode(options: GraphPinNodeOptions): Promise<void> {
    const service = await this.createPinningService();
    await service.pinNode(options);
    await this.emitPinningEvent(options.nodeId, GraphExecutionEventType.NODE_PINNED);
  }

  /**
   * Pins a node of a completed run, deriving its execution plan from the
   * run's document. This is the run-scoped entrypoint the HTTP run controller
   * exposes, so a client pins against the data a run actually produced instead
   * of submitting a document, plan and result itself.
   *
   * @param run - The completed run whose node is pinned.
   * @param nodeId - The node to pin.
   * @param options - Optional dependency inclusion and namespace.
   * @throws {GraphExecutionError} when the run has no completed result.
   */
  async pinRunNode(
    run: GraphRun,
    nodeId: string,
    options: { includeDependencies?: boolean; namespace?: string } = {},
    ...args: MaybeContextualArg<Context>
  ): Promise<void> {
    const result = run.result;
    if (!result || !result.document) {
      throw new GraphPinningError(
        `Graph run '${run.runId}' has no completed result to pin from`,
        { runId: run.runId }
      );
    }
    const plan = await this.planDocument(result.document, ...args);
    await this.pinNode({
      document: result.document,
      plan,
      result,
      nodeId,
      ...(options.includeDependencies !== undefined
        ? { includeDependencies: options.includeDependencies }
        : {}),
      ...(options.namespace !== undefined
        ? { namespace: options.namespace }
        : {}),
    });
  }

  /**
   * Removes every pinned value for a node of a completed run. Unpinning does
   * not need the run: a node's pin is addressed by workflow and node id, so
   * this keeps working after the run's data has been pruned.
   *
   * @param run - The run whose node is unpinned (used for the workflow id).
   * @param nodeId - The node to unpin.
   * @param options - Optional namespace partition.
   * @returns The number of pinned values removed.
   */
  async unpinRunNode(
    run: GraphRun,
    nodeId: string,
    options: { namespace?: string } = {}
  ): Promise<number> {
    const service = await this.createPinningService();
    const removed = await service.unpinNodeValues(
      run.workflowId,
      nodeId,
      options.namespace
    );
    if (removed > 0) {
      await this.emitPinningEvent(
        nodeId,
        GraphExecutionEventType.NODE_UNPINNED
      );
    }
    return removed;
  }

  /**
   * Removes every expired pinned value and releases the files it held.
   *
   * @param now - The reference time (default: now).
   * @returns The number of expired pins removed.
   */
  async sweepExpiredPins(now: Date = new Date()): Promise<number> {
    return (await this.createPinningService()).sweepExpired(now);
  }

  /**
   * Unpins a node by its fingerprint.
   */
  async unpinNode(options: GraphUnpinNodeOptions): Promise<void> {
    const service = await this.createPinningService();
    await service.unpinNode(options);
    await this.emitPinningEvent(options.nodeId, GraphExecutionEventType.NODE_UNPINNED);
  }

  /**
   * Validates and plans a canonical document exactly as {@link execute} does,
   * without running it. Used by the run-scoped pinning entrypoints so a pin
   * derives the same plan the run used.
   *
   * @param submitted - The canonical document to plan.
   * @returns The resolved execution plan.
   * @throws {GraphDocumentValidationError} when the document fails validation.
   */
  async planDocument(
    submitted: GraphWorkflowDocument,
    ...args: MaybeContextualArg<Context>
  ): Promise<GraphExecutionPlan> {
    const document = graphNestLoopBodies(submitted).document;
    const { ctx } = (await this.logCtx(args, "plan", true)).for(
      this.planDocument
    );
    const validation = await this.documentValidator.validate(document, 0, ctx);
    if (!validation.valid || !validation.resolved) {
      throw new GraphDocumentValidationError(
        `Graph workflow document '${document.id}' failed validation with ${validation.issues.length} issue(s)`,
        validation.issues
      );
    }
    return this.planner.plan(validation.resolved, ctx);
  }

  /**
   * Creates a {@link GraphPinningService} backed by the active backend's
   * dedicated pin store when it exposes one (the Mastra lane routes pins to
   * its `pins` persistence layer), falling back to the engine value adapter
   * for backends without a pin store (the local lane).
   */
  private async createPinningService(): Promise<GraphPinningService> {
    let store: GraphValueRepository | undefined;
    const backend = this.client?.backend as
      | {
          pinningStore?: () => Promise<GraphValueRepository | undefined>;
        }
      | undefined;
    if (backend && typeof backend.pinningStore === "function") {
      try {
        store = await backend.pinningStore();
      } catch {
        store = undefined;
      }
    }
    store ??= createGraphValueRepository(this.valueAdapter);
    return new GraphPinningService(
      store,
      new GraphPinningPolicy(),
      new GraphPinningDependencyResolver(),
      this.binaryStore
    );
  }

  /**
   * Emits a pinning-related event to all observers.
   */
  private async emitPinningEvent(
    nodeId: string,
    type: GraphExecutionEventType
  ): Promise<void> {
    const factory = new GraphExecutionEventFactory();
    const event = factory.create({
      id: "",
      sequence: 0,
      timestamp: new Date(),
      runId: "pinning",
      workflowId: "",
      type,
      nodeId,
      path: [],
    } as Omit<GraphExecutionEvent, "id" | "sequence" | "timestamp">);
    await this.emitter.updateObservers(event);
  }

  /**
   * Fills unprovided workflow inputs with their declared port defaults.
   */
  private withWorkflowInputDefaults(
    document: GraphWorkflowDocument,
    inputs: GraphExecutionValues
  ): GraphExecutionValues {
    const seeded = { ...inputs };
    for (const port of document.inputs as GraphWorkflowPortInstance[]) {
      if (
        seeded[port.id] === undefined &&
        port.defaultValue !== undefined
      ) {
        seeded[port.id] = port.defaultValue;
      }
    }
    return seeded;
  }

  /**
   * Merges default options with the given options.
   */
  private mergeOptions(
    options: GraphExecutionOptions
  ): GraphExecutionOptions {
    return {
      failFast: true,
      validateInputs: true,
      validateOutputs: true,
      maxLoopIterations: GRAPH_MAX_LOOP_ITERATIONS,
      maxForeachIterations: GRAPH_MAX_FOREACH_ITERATIONS,
      usePinnedValues: true,
      writeThroughCache: false,
      path: [],
      metadata: {},
      ...this.defaultOptions,
      ...options,
    };
  }

  private assertNotAborted(opts: GraphExecutionOptions): void {
    if (opts.abortSignal?.aborted === true) {
      throw new GraphRunCancelledError(opts.runId ?? "unknown");
    }
  }

  /**
   * Registers a run in the sub-workflow depth/child-budget bookkeeping and
   * fails closed when either bound would be exceeded.
   *
   * Depth is inherited through the `parentRunId` chain and only increments when
   * the execution itself is a `subworkflow` edge (the last path segment), so
   * loop bodies remain governed by their iteration caps. The child-run budget
   * is tracked per root run and increments for every sub-workflow child.
   */
  private enterExecutionBudget(
    runId: string,
    opts: GraphExecutionOptions
  ): void {
    const parentRunId = opts.parentRunId;
    const path = opts.path ?? [];
    const isSubWorkflowEdge = path[path.length - 1] === "subworkflow";
    const pathDepth = path.filter((segment) => segment === "subworkflow").length;
    const parentDepth = parentRunId
      ? this.runSubWorkflowDepth.get(parentRunId) ??
        Math.max(0, pathDepth - (isSubWorkflowEdge ? 1 : 0))
      : 0;
    const depth = parentRunId ? parentDepth + (isSubWorkflowEdge ? 1 : 0) : 0;
    const maxDepth = opts.maxSubWorkflowDepth ?? GRAPH_MAX_SUB_WORKFLOW_DEPTH;
    if (depth > maxDepth) {
      throw new GraphExecutionError(
        `Graph run '${runId}' exceeds the maximum sub-workflow depth of ${maxDepth}`,
        "GRAPH_SUB_WORKFLOW_DEPTH_EXCEEDED",
        { runId, parentRunId, depth, maxDepth }
      );
    }

    if (!parentRunId) {
      this.runSubWorkflowDepth.set(runId, depth);
      this.runRootId.set(runId, runId);
      this.rootChildRunCounts.set(runId, 0);
      return;
    }

    const rootRunId = this.runRootId.get(parentRunId) ?? parentRunId;
    const maxChildren = opts.maxChildRuns ?? GRAPH_MAX_CHILD_RUNS;
    let childCount = this.rootChildRunCounts.get(rootRunId) ?? 0;
    if (isSubWorkflowEdge) {
      childCount += 1;
      if (childCount > maxChildren) {
        throw new GraphExecutionError(
          `Graph run '${rootRunId}' exceeds the maximum of ${maxChildren} sub-workflow child runs`,
          "GRAPH_SUB_WORKFLOW_CHILD_LIMIT_EXCEEDED",
          { runId, rootRunId, parentRunId, childCount, maxChildren }
        );
      }
      this.rootChildRunCounts.set(rootRunId, childCount);
    }
    this.runSubWorkflowDepth.set(runId, depth);
    this.runRootId.set(runId, rootRunId);
  }

  /**
   * Releases a finished run's depth/root bookkeeping. The root's child count is
   * removed only when the root itself finishes, after all descendants.
   */
  private releaseExecutionBudget(runId: string): void {
    const rootRunId = this.runRootId.get(runId);
    this.runSubWorkflowDepth.delete(runId);
    this.runRootId.delete(runId);
    if (rootRunId === runId) {
      this.rootChildRunCounts.delete(runId);
    }
  }

  /**
   * Generates a cryptographically random run id. `crypto.randomUUID` is always
   * available in the backend runtimes as-graph targets; the frontend never
   * creates run ids. If it is somehow unavailable the engine fails loudly
   * rather than falling back to a predictable, guessable id.
   *
   * @throws {GraphExecutionError} when `crypto.randomUUID` is unavailable.
   */
  private generateRunId(): string {
    const cryptoApi = globalThis.crypto;
    if (!cryptoApi || typeof cryptoApi.randomUUID !== "function") {
      throw new GraphExecutionError(
        "Cannot generate a graph run id: crypto.randomUUID is unavailable in this runtime",
        "GRAPH_RUN_ID_ERROR",
        { runtime: typeof globalThis.crypto }
      );
    }
    return cryptoApi.randomUUID();
  }
}
