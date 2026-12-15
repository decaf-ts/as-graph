/**
 * @module as-graph/nest/graph/GraphExecutionModule
 * @summary NestJS graph backend module wiring (DECAF-50 §4.10–§4.16).
 * @description The dynamic module assembling the graph backend: the
 * {@link GraphExecutionEngine}, the trusted {@link GraphNodeCatalogue} with
 * built-in registrations, the run lifecycle services and stores, and the
 * HTTP/SSE controllers (catalogue, workflows, runs) — each configurable with
 * authentication enforcement and backend-enforced resource limits via
 * {@link GraphExecutionModuleOptions}.
 */
import {
  DynamicModule,
  Injectable,
  Module,
  OnApplicationShutdown,
  Provider,
  Type,
} from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import {
  DecafAuthModule,
  type DecafAuthModuleOptions,
} from "@decaf-ts/for-nest";
import type { AuthHandler } from "@decaf-ts/for-http/server";

import { Adapter } from "@decaf-ts/core";
import { RamAdapter, RamFlavour } from "@decaf-ts/core/ram";
import type { GraphRunLimits, GraphWorkflowDocument } from "../../shared/graph";
import type { GraphExecutionBackend } from "../../engine/execution/GraphExecutionBackend";
import type { GraphNodeCredentialServices } from "../../engine/credentials/GraphNodeCredentials";
import type { GraphBinaryStore } from "../../engine/binary/GraphBinaryStore";
import { BlobGraphBinaryStore } from "../../engine/binary/BlobGraphBinaryStore";
import { BlobGraphRunDataStore } from "../../engine/runs/GraphRunDataStore";
import { BusGraphRunEventStore } from "../../engine/runs/bus/GraphRunBus";
import type { GraphTelemetryHandle } from "../../engine/telemetry/GraphTelemetry";
import { GraphHealthController, GRAPH_TELEMETRY } from "./GraphHealthController";
import {
  GraphExecutionEngine,
  GraphNodeCatalogue,
  GraphNodeModelService,
  GraphRunService,
  GraphStoreError,
  type GraphCredentialAuthorizer,
  type GraphNamespaceMatchOptions,
} from "../../";
import {
  RamGraphRunEventStore,
  RamGraphRunStore,
} from "../../ram";
import { createDemoEngineConfig } from "./GraphExecutorRegistryFactory";
import {
  DEFAULT_GRAPH_CATALOGUE_RATE_LIMIT,
  GraphNodeCatalogueController,
  GRAPH_CATALOGUE_CONTROLLER_OPTIONS,
  type GraphCatalogueControllerOptions,
} from "./GraphNodeCatalogueController";
import {
  GraphRunController,
  GRAPH_RUN_OPTIONS,
  type GraphRunControllerOptions,
} from "./GraphRunController";
import {
  MASTRA_RUN_METRICS_DELEGATION,
  mastraRunMetricsDelegationOf,
} from "../../mastra/MastraRunMetricsEndpoint";
import { GraphWorkflowService } from "../../engine/services/GraphWorkflowService";
import { GraphEnvironment } from "../../engine/services/GraphEnvironment";
import type { GraphWorkflowServiceOptions } from "../../engine/services/GraphEnvironment";
import { GRAPH_CODE_MAX_TIMEOUT_MS } from "../../engine/constants";
import type { GraphRunServiceOptions } from "../../engine/runs/GraphRunService";
import {
  GraphWorkflowController,
  GRAPH_WORKFLOW_OPTIONS,
  type GraphWorkflowControllerOptions,
} from "./GraphWorkflowController";
import {
  GraphEngineController,
} from "./GraphEngineController";
import {
  DEFAULT_GRAPH_ENGINE_RATE_LIMIT,
  GRAPH_ENGINE_CAPABILITY_OPTIONS,
  GraphEngineCapabilityService,
  type GraphEngineCapabilityOptions,
} from "./GraphEngineCapabilityService";

/**
 * Generous app-wide default request-rate limit (SAA-1950 F7). The expensive
 * catalogue `resolve`/`methods` routes carry their own `@Throttle` limits; every
 * other graph route shares this baseline so the whole surface is throttled by the
 * `@nestjs/throttler` guard instead of relying on hand-rolled per-IP buckets.
 */
const DEFAULT_GRAPH_REQUEST_RATE_LIMIT = { ttl: 60_000, limit: 600 };

/**
 * Detects a Keycloak auth handler so the module can auto-enable engine
 * authorization. Matches the handler's static provider marker when present and
 * otherwise walks the prototype chain for a `Keycloak*` constructor.
 */
function isKeycloakAuthHandler(handler?: Type<AuthHandler>): boolean {
  if (!handler) return false;
  const marker = (handler as unknown as { authProvider?: unknown })
    .authProvider;
  if (marker === "keycloak") return true;
  let proto: object | null = handler.prototype;
  while (proto) {
    const name = (proto as { constructor?: { name?: string } }).constructor
      ?.name;
    if (name && /keycloak/i.test(name)) return true;
    proto = Object.getPrototypeOf(proto);
  }
  return false;
}

/**
 * Resolves whether the engine enforces namespace authorization: `"auto"`
 * (default) enables it exactly when a Keycloak auth handler is configured.
 */
function resolveGraphAuthEnabled(
  options: GraphExecutionModuleOptions
): boolean {
  const mode = options.auth ?? "auto";
  if (mode === "enabled") return true;
  if (mode === "disabled") return false;
  return isKeycloakAuthHandler(options.authHandler);
}

/**
 * Options for {@link GraphExecutionModule.forRoot}: adapter bootstrapping
 * plus per-API (catalogue, workflows, runs) authentication and limit
 * configuration.
 *
 * @property {Array} drivers - Every enabled execution driver the host registered (SAA-4579). A workflow's
 * `@driver`/`@config` selection at run admission routes among these; when omitted only `backend` is routable.
 */
export interface GraphExecutionModuleOptions {
  /**
   * When `true`, the module explicitly bootstraps a default RamAdapter for
   * standalone development. Defaults to `false` (secure default): the module
   * never installs or overrides a global adapter unless the host asks for it.
   * When `false`, the host application must already have configured a Decaf
   * adapter via `DecafModule.forRoot(...)`; the module fails loudly at
   * construction if no adapter is current.
   */
  initAdapter?: boolean;
  /**
   * Adapter user identifier passed to `RamAdapter` when `initAdapter` is
   * `true`. Ignored when `initAdapter` is `false`.
   * Defaults to `"graph-engine"`.
   */
  adapterUser?: string;
  /**
   * Options for the node catalogue HTTP API (DECAF-50 §4.13): authentication
   * enforcement and backend-enforced rate limits for the expensive
   * `resolve`/`methods` operations.
   */
  catalogue?: GraphCatalogueControllerOptions;
  /**
   * Options for the canonical workflow persistence HTTP API (DECAF-50 §4.10):
   * authentication enforcement and backend-enforced document resource limits.
   */
  workflows?: GraphWorkflowControllerOptions & GraphWorkflowServiceOptions;
  /**
   * Options for the asynchronous run lifecycle API (DECAF-50 §4.14–§4.15):
   * authentication enforcement and backend-enforced run resource limits.
   * The service-level `allowAnonymousAccess` tolerance is supplied through the
   * intersected {@link GraphRunServiceOptions} and forwarded to
   * {@link GraphRunService}; it is intentionally not a controller option
   * (SAA-93 F3).
   */
  runs?: GraphRunControllerOptions & GraphRunServiceOptions;
  /**
   * Options for the engine capability HTTP API (SAA-197, SAA-193 C20/C21):
   * authentication mode, the advertised default engine id, and the engine-route
   * rate limit. The capability manifest is derived statically at boot from the
   * registered backends and never read from the environment or a remote engine.
   */
  engines?: GraphEngineCapabilityOptions;
  /**
   * Pluggable execution backend the host selects as the engine's active backend
   * (SAA-706). When omitted the engine falls back to the registry's current
   * backend and then to the built-in {@link LocalGraphExecutionBackend}, so the
   * standard local host needs no wiring. A host that boots a translated/remote
   * engine (Mastra, Dagster) constructs its backend, registers it, and passes it
   * here; the capability manifest then advertises that engine's flavour. The
   * backend must already be registered under its flavour (constructing the
   * wrapper does this) so the manifest and the per-engine catalogue agree.
   */
  backend?: GraphExecutionBackend<any>;
  // Every enabled execution driver the host registered (SAA-4579). A workflow's
  // `@driver`/`@config` selection at run admission routes among these. When
  // omitted only `backend` is routable, preserving single-engine behaviour.
  // Documented via the interface @property tag because better-docs cannot parse
  // the readonly generic-array type annotation into JSDoc.
  drivers?: readonly GraphExecutionBackend<any>[];
  /** The deployment default driver id (`GRAPH_BACKEND_ENGINE`). */
  defaultEngineId?: string;
  /** Driver ids this deployment recognises even when not yet registered. */
  knownDriverIds?: readonly string[];
  /**
   * Async factory constructing the active backend at engine-boot time
   * (SAA-836 O1). Used when the backend needs awaited host wiring (for
   * example the mastra engine's runtime/observability/persistence bootstrap),
   * so the host cannot supply the instance synchronously. Takes precedence
   * below `backend`: when both are set, `backend` wins and the factory is
   * ignored. The factory must construct and register the backend itself (the
   * mastra wrapper does this on construction).
   */
  backendFactory?: () => Promise<GraphExecutionBackend<any>>;
  /**
   * Canonical workflow documents to seed into the active backend's catalogue at
   * boot, so the per-engine workflow catalogue
   * (`graph/engines/{engineId}/workflows`) and the ownership-filtered serving
   * list (`graph/workflows`) serve the host's fixture set for whichever engine
   * the host booted. The seed is engine-dependent (persistence for local,
   * translated catalogue for Mastra, read-only catalogue for Dagster) and fails
   * closed when the active backend exposes no seed surface.
   */
  seedWorkflows?: readonly GraphWorkflowDocument[];
  /**
   * Production hosts MUST wire a {@link GraphCredentialAuthorizer} backed by
   * their credential store (DECAF-50 §4.8 stage 8). Without it, stage-8
   * credential checks are shape/type-only: a reference that is
   * well-formed and type-matched is accepted without verifying that the
   * credential exists or that the run is authorized to use it (SAA-595 F8).
   */
  credentialAuthorizer?: GraphCredentialAuthorizer;
  /**
   * Ctx-bound Phase A credential/secret services used by every
   * credential-bearing node. When omitted, nodes that require a credential
   * fail closed instead of reading secrets from the Environment.
   */
  nodeCredentials?: GraphNodeCredentialServices;
  /**
   * Decaf adapter backing cached/pinned value persistence. When omitted the
   * engine falls back to the globally configured adapter (`Adapter.current`),
   * which the host configures via `DecafModule.forRoot(...)` or, for standalone
   * development, by passing `initAdapter: true`. The module never installs an
   * adapter of its own.
   */
  valueAdapter?: Adapter<any, any, any, any>;
  /**
   * Decaf adapter backing run and run-event persistence (DECAF-50 §4.14–§4.16).
   * When omitted the module falls back to `valueAdapter` and then to the globally
   * configured adapter (`Adapter.current`), which the host configures via
   * `DecafModule.forRoot(...)` or, for standalone development, by passing
   * `initAdapter: true`. Runs and run events are always persisted through the
   * adapter-backed `@repository()` stores; the module never keeps them in a
   * process-local map.
   */
  runAdapter?: Adapter<any, any, any, any>;
  /**
   * Where the engine keeps the bytes of workflow binaries. The standalone
   * backend passes a {@link BlobGraphBinaryStore} over an integrations blob
   * store (`createGraphBinaryStore`, S3 by default); `false` keeps binaries
   * inline; unset uses the engine's in-process store.
   */
  binaryStore?: GraphBinaryStore | false;
  /**
   * Telemetry providers started by the host (`startGraphTelemetry`); enables
   * `GET /graph/metrics` when Prometheus is on.
   */
  telemetry?: GraphTelemetryHandle;
  /**
   * Auth handler installed via `DecafAuthModule.forRoot(...)` (the for-nest
   * pattern). When provided, the handler primes the request context with the
   * authenticated `user` / `roles` / `namespaces` / `organization`, which the
   * graph engine reads to authorize each workflow and node. Typical value:
   * `KeycloakAuthHandler` or `KeycloakNamespaceAuthHandler` from
   * `@decaf-ts/integrations/nest`. When omitted, no auth middleware or
   * interceptor is installed and graph auth requirements fail closed.
   */
  authHandler?: Type<AuthHandler>;
  /**
   * Whether the engine enforces workflow/node namespace authorization.
   * `"auto"` (default) enables it exactly when `authHandler` is a Keycloak
   * handler; `"enabled"` always enforces it and `"disabled"` never does.
   */
  auth?: "auto" | "enabled" | "disabled";
  /**
   * Namespace decomposition comparison policy forwarded to the engine. Defaults
   * to `inherit`: a broader department grant covers a narrower sub-department
   * requirement.
   */
  authMatch?: GraphNamespaceMatchOptions;
  /**
   * When `true` (and `authHandler` is set), the auth handler emits OCSF-style
   * access logs. Forwarded to `DecafAuthModule.forRoot({ logAccess })`.
   */
  authLogAccess?: boolean;
  /**
   * When `true` (default when `authHandler` is set), the auth interceptor is
   * registered globally. Set to `false` to install the handler without a global
   * interceptor (routes opt in with `@Auth()`).
   */
  authGlobal?: boolean;
}

/**
 * NestJS module wiring the graph execution stack (DECAF-50 §4.13–§4.16): the
 * engine, catalogue, workflow persistence, run lifecycle/SSE controllers,
 * and their services. Configure via {@link GraphExecutionModule.forRoot}.
 */
/**
 * Builds and starts the run service: the run data lives next to the files
 * when the binary store is blob-backed, a non-local bus also fans the event
 * store out across processes, and the service claims runs once started.
 */
async function createGraphRunService(
  engine: GraphExecutionEngine,
  runStore: RamGraphRunStore,
  eventStore: RamGraphRunEventStore,
  options: GraphExecutionModuleOptions,
  base: GraphRunServiceOptions
): Promise<GraphRunService> {
  const runs = options.runs ?? {};
  const binaryStore = engine.binaryStore;
  const runData =
    runs.runData ??
    (binaryStore instanceof BlobGraphBinaryStore
      ? new BlobGraphRunDataStore(binaryStore.service)
      : undefined);
  const events =
    runs.bus && runs.bus.kind !== "in-process"
      ? new BusGraphRunEventStore(eventStore, runs.bus)
      : eventStore;
  const service = new GraphRunService(engine, runStore, events, {
    ...base,
    ...(runData ? { runData } : {}),
    ...(runs.queue ? { queue: runs.queue } : {}),
    ...(runs.bus ? { bus: runs.bus } : {}),
    ...(runs.role ? { role: runs.role } : {}),
    ...(runs.workerId ? { workerId: runs.workerId } : {}),
    ...(runs.heartbeatMs !== undefined ? { heartbeatMs: runs.heartbeatMs } : {}),
    ...(runs.leaseMs !== undefined ? { leaseMs: runs.leaseMs } : {}),
    ...(runs.recoveryIntervalMs !== undefined
      ? { recoveryIntervalMs: runs.recoveryIntervalMs }
      : {}),
    ...(runs.maxQueueDepth !== undefined ? { maxQueueDepth: runs.maxQueueDepth } : {}),
    ...(runs.quotas ? { quotas: runs.quotas } : {}),
    ...(runs.idempotencyTtlMs !== undefined
      ? { idempotencyTtlMs: runs.idempotencyTtlMs }
      : {}),
  });
  await service.start();
  return service;
}

/** Graceful shutdown of the run service when the Nest application stops. */
@Injectable()
class GraphRunLifecycle implements OnApplicationShutdown {
  constructor(private readonly runs: GraphRunService) {}

  async onApplicationShutdown(): Promise<void> {
    await this.runs.shutdown();
  }
}

@Module({})
export class GraphExecutionModule {
  /**
   * Creates the dynamic module. Installs a default RamAdapter only when
   * `initAdapter` is explicitly `true` (secure default: `false`); otherwise
   * the host must have configured a Decaf adapter, and construction fails
   * loudly with a Decaf error when none is current. Wires the optional
   * {@link GraphCredentialAuthorizer} into the engine's stage-8 validator
   * (SAA-595 F8), and applies the workflow options to the
   * {@link GraphWorkflowService} singleton via its {@link
   * GraphWorkflowService.configure} method, since `@service` constructor
   * injection does not forward provider options reliably.
   */
  static forRoot(
    options: GraphExecutionModuleOptions = {}
  ): DynamicModule {
    const initAdapter = options.initAdapter === true;
    const adapterUser = options.adapterUser ?? "graph-engine";
    const catalogueOptions = options.catalogue ?? {};
    const resolveRateLimit = {
      ...DEFAULT_GRAPH_CATALOGUE_RATE_LIMIT,
      ...(catalogueOptions.resolveRateLimit ?? {}),
    };
    const methodsRateLimit = {
      ...DEFAULT_GRAPH_CATALOGUE_RATE_LIMIT,
      ...(catalogueOptions.methodsRateLimit ?? {}),
    };
    const engineOptions = options.engines ?? {};
    const engineRateLimit = {
      ...DEFAULT_GRAPH_ENGINE_RATE_LIMIT,
      ...(engineOptions.rateLimit ?? {}),
    };

    // Backend services consume their options from the accumulated graph
    // environment (`@decaf-ts/logging`), never from injectable config objects.
    // Host-supplied `workflows` options are accumulated into the environment
    // before the service provider is built. The `execution` sibling leaf is
    // accumulated in the same call so it survives the raw-object accumulate.
    if (options.workflows) {
      const serviceOptions: GraphWorkflowServiceOptions = {};
      if (options.workflows.limits) {
        serviceOptions.limits = options.workflows.limits;
      }
      if (options.workflows.allowAnonymousAccess !== undefined) {
        serviceOptions.allowAnonymousAccess =
          options.workflows.allowAnonymousAccess;
      }
      GraphEnvironment.accumulate({
        graph: {
          workflows: serviceOptions as Required<GraphWorkflowServiceOptions>,
          execution: { maxCodeTimeoutMs: GRAPH_CODE_MAX_TIMEOUT_MS },
        },
      });
    }

    // Adapter resolution gates every config consumer: the engine and catalogue
    // providers both await it, so a fail-closed construction (no Decaf adapter
    // and `initAdapter:false`) rejects with a `GraphStoreError` before
    // `createDemoEngineConfig` builds — and therefore mutates — the
    // process-global `GraphNodeCatalogue` singleton. Memoised so concurrent
    // consumers share a single check.
    let adapterReady: Promise<void> | undefined;
    const ensureAdapter = () =>
      (adapterReady ??= (async () => {
        if (initAdapter) {
          // Decaf adapters register in a process-global cache under their
          // flavour; a second `RamAdapter` construction with the same
          // flavour throws. Reuse an already-registered RAM adapter (for
          // example one routed by the mastra per-layer persistence layer)
          // instead of colliding with it.
          let existingRam: Adapter<any, any, any, any> | undefined;
          try {
            existingRam = Adapter.get(RamFlavour);
          } catch {
            existingRam = undefined;
          }
          if (existingRam) {
            Adapter.setCurrent(RamFlavour);
            return;
          }
          RamAdapter.decoration();
          Adapter.setCurrent(RamFlavour);
          new RamAdapter({ user: adapterUser });
          return;
        }
        // A host-supplied adapter satisfies the engine without a global one.
        if (options.valueAdapter) return;
        try {
          // `Adapter.current` throws a Decaf `InternalError` when no flavour is
          // set; normalise it to a GraphStoreError that names the fix.
          void Adapter.current;
        } catch {
          throw new GraphStoreError(
            "GraphExecutionModule requires a configured Decaf adapter: pass `initAdapter: true` to install the standalone RamAdapter, or configure one via DecafModule.forRoot(...) before importing the module",
            { initAdapter: options.initAdapter }
          );
        }
      })());

    let engineConfig: ReturnType<typeof createDemoEngineConfig> | undefined;
    const sharedConfig = async () => {
      await ensureAdapter();
      return (engineConfig ??= createDemoEngineConfig(options.valueAdapter));
    };

    // Run/run-event persistence always flows through the adapter-backed
    // `@repository()` stores. Resolve the run adapter once (memoised) so the run
    // store and the run-event store share the same adapter the host provided.
    let runAdapter: Promise<Adapter<any, any, any, any>> | undefined;
    const sharedRunAdapter = () =>
      (runAdapter ??= (async () => {
        await ensureAdapter();
        if (options.runAdapter) return options.runAdapter;
        if (options.valueAdapter) return options.valueAdapter;
        const current = Adapter.current;
        if (!current) {
          throw new GraphStoreError(
            "GraphExecutionModule requires a configured Decaf adapter for run persistence: pass `initAdapter: true` to install the standalone RamAdapter, or configure one via DecafModule.forRoot(...) before importing the module",
            { initAdapter: options.initAdapter }
          );
        }
        return current;
      })());

    const providers: Provider[] = [
      {
        provide: GraphExecutionEngine,
        useFactory: async (workflowService: GraphWorkflowService) => {
          const config = await sharedConfig();
          // O1: a host that cannot construct its backend synchronously (the
          // mastra engine boot awaits runtime wiring) supplies the async
          // factory instead; `backend` keeps precedence when both are set.
          const backend =
            options.backend ??
            (options.backendFactory ? await options.backendFactory() : undefined);
          const engine = new GraphExecutionEngine();
          await engine.boot({
            ...config,
            ...(backend ? { backend } : {}),
            ...(options.drivers ? { drivers: options.drivers } : {}),
            ...(options.defaultEngineId
              ? { defaultEngineId: options.defaultEngineId }
              : {}),
            ...(options.knownDriverIds
              ? { knownDriverIds: options.knownDriverIds }
              : {}),
            ...(options.seedWorkflows
              ? { seedWorkflows: options.seedWorkflows }
              : {}),
            workflowStore: workflowService,
            ...(options.binaryStore !== undefined
              ? { binaryStore: options.binaryStore }
              : {}),
            authEnabled: resolveGraphAuthEnabled(options),
            ...(options.authMatch ? { authMatch: options.authMatch } : {}),
            ...(options.credentialAuthorizer
              ? { credentialAuthorizer: options.credentialAuthorizer }
              : {}),
            ...(options.nodeCredentials
              ? { nodeCredentials: options.nodeCredentials }
              : {}),
          });
          return engine;
        },
        inject: [GraphWorkflowService],
      },
      {
        provide: GraphNodeCatalogue,
        useFactory: async () => (await sharedConfig()).catalogue,
      },
      {
        provide: GRAPH_CATALOGUE_CONTROLLER_OPTIONS,
        useValue: options.catalogue ?? {},
      },
      {
        provide: GRAPH_WORKFLOW_OPTIONS,
        useValue: (options.workflows ?? {}) as GraphWorkflowControllerOptions,
      },
      {
        provide: GRAPH_RUN_OPTIONS,
        useValue: (options.runs ?? {}) as GraphRunControllerOptions,
      },
      {
        provide: GRAPH_ENGINE_CAPABILITY_OPTIONS,
        useValue: engineOptions,
      },
      {
        // SAA-836 S2: same-endpoint mastra run-metrics delegation for the
        // editor runs endpoint. Resolves to `undefined` for every non-mastra
        // backend (capability fail-closed), so the endpoint keeps its local
        // behaviour unchanged on the other engines.
        provide: MASTRA_RUN_METRICS_DELEGATION,
        useFactory: (engine: GraphExecutionEngine) =>
          mastraRunMetricsDelegationOf(engine.backend),
        inject: [GraphExecutionEngine],
      },
      {
        provide: GraphEngineCapabilityService,
        useFactory: (engine: GraphExecutionEngine) =>
          new GraphEngineCapabilityService(engineOptions, engine),
        inject: [GraphExecutionEngine],
      },
      {
        provide: RamGraphRunStore,
        useFactory: async () => new RamGraphRunStore(await sharedRunAdapter()),
      },
      {
        provide: RamGraphRunEventStore,
        useFactory: async () =>
          new RamGraphRunEventStore(
            await sharedRunAdapter(),
            options.runs?.limits ?? {}
          ),
      },
      {
        provide: GraphWorkflowService,
        useFactory: async () => {
          const service = new GraphWorkflowService();
          // Seed the ownership-filtered serving list (`GET /graph/workflows`)
          // with the host's fixture registry so it lists the full fixture set
          // for whichever engine the host booted. Uses the tolerant boot-seed
          // surface (`seedDocument`): a fixture id a durable store already holds
          // as a user-owned row is skipped and logged instead of rejecting the
          // async factory and failing Nest bootstrap (F2 availability fix). The
          // engine independently seeds the active backend's own catalogue for
          // the engine-scoped list
          // (`GET /graph/engines/{engineId}/workflows`); for the local variant
          // both paths resolve to this same service and the re-save is an
          // owner-equality-preserving update.
          if (options.seedWorkflows && options.seedWorkflows.length > 0) {
            for (const document of options.seedWorkflows) {
              await service.seedDocument(document.id, document);
            }
          }
          return service;
        },
      },
      {
        // Expose registered node kinds through repository/adapter CRUD/listing
        // (SAA-774 R3): mirror the populated catalogue into the RAM-backed
        // `GraphNodeModel` rows at boot so `GraphNodeRepository` listing/read
        // works out of the box for whichever engine the host booted.
        provide: GraphNodeModelService,
        useFactory: async (catalogue: GraphNodeCatalogue) => {
          const service = new GraphNodeModelService();
          await service.syncFromCatalogue(catalogue);
          return service;
        },
        inject: [GraphNodeCatalogue],
      },
      {
        provide: GraphRunService,
        useFactory: async (
          engine: GraphExecutionEngine,
          runStore: RamGraphRunStore,
          eventStore: RamGraphRunEventStore,
          workflowService: GraphWorkflowService
        ) =>
          createGraphRunService(engine, runStore, eventStore, options, {
            limits: (options.runs?.limits ?? {}) as GraphRunLimits,
            allowAnonymousAccess: options.runs?.allowAnonymousAccess === true,
            ...(options.runs?.retention
              ? { retention: options.runs.retention }
              : {}),
            documentResolver: {
              resolve: async (workflowId, _ownerUser, ...args) =>
                workflowService.getDocument(workflowId, ...args),
            },
          }),
        inject: [
          GraphExecutionEngine,
          RamGraphRunStore,
          RamGraphRunEventStore,
          GraphWorkflowService,
        ],
      },
    ];

    const imports: DynamicModule["imports"] = [
      ThrottlerModule.forRoot([
        {
          name: "default",
          ttl: DEFAULT_GRAPH_REQUEST_RATE_LIMIT.ttl,
          limit: DEFAULT_GRAPH_REQUEST_RATE_LIMIT.limit,
        },
        {
          name: "resolve",
          ttl: resolveRateLimit.windowMs,
          limit: resolveRateLimit.maxRequests,
        },
        {
          name: "methods",
          ttl: methodsRateLimit.windowMs,
          limit: methodsRateLimit.maxRequests,
        },
        {
          name: "engines",
          ttl: engineRateLimit.windowMs,
          limit: engineRateLimit.maxRequests,
        },
      ]),
    ];

    // Auth (for-nest pattern): when the host supplies an AuthHandler, install
    // `DecafAuthModule` so the handler primes every request context with the
    // authenticated principal the engine authorizes against. Without a handler the
    // graph auth gate fails closed on any workflow/node that declares namespaces.
    if (options.authHandler) {
      imports.push(
        DecafAuthModule.forRoot({
          global: options.authGlobal ?? true,
          handler: options.authHandler,
          logAccess: options.authLogAccess === true,
        } as unknown as DecafAuthModuleOptions)
      );
    }

    return {
      module: GraphExecutionModule,
      imports,
      controllers: [
        GraphNodeCatalogueController,
        GraphWorkflowController,
        GraphRunController,
        GraphEngineController,
        GraphHealthController,
      ],
      providers: [
        ...providers,
        { provide: GRAPH_TELEMETRY, useValue: options.telemetry },
        GraphRunLifecycle,
        { provide: APP_GUARD, useClass: ThrottlerGuard },
      ],
      exports: [
        GraphExecutionEngine,
        GraphNodeCatalogue,
        RamGraphRunStore,
        RamGraphRunEventStore,
        GraphRunService,
        GraphWorkflowService,
        GraphNodeModelService,
        GraphEngineCapabilityService,
      ],
    };
  }
}
