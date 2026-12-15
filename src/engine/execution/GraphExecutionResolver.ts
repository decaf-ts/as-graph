/**
 * @module as-graph/execution/GraphExecutionResolver
 * @summary Admission-time resolution of a workflow's execution driver/profile.
 * @description Resolves the per-workflow driver selection exactly once, before
 * the run starts, using the fixed precedence: per-run override → decorator
 * resolver → persisted literal snapshot → deployment default
 * (`GRAPH_BACKEND_ENGINE`). Resolvers are trusted host code, evaluated once,
 * bounded by a short timeout, and fail closed with a typed `GRAPH_DRIVER_*`
 * error. The resolved native feature bag and source are reported on the run.
 */
import type { GraphWorkflowDocument } from "../../shared/graph";
import type {
  GraphConfiguredDriverId,
  GraphExecutionFallback,
  GraphExecutionResolutionContext,
  GraphExecutionResolutionSource,
  GraphExecutionSnapshot,
  GraphExecutionValueOrResolver,
  GraphNativeDriverFeatures,
  GraphNativeDriverFeaturesInput,
  GraphNativeProfile,
  GraphObservabilityLevel,
  GraphObservabilitySelection,
} from "../../shared/graph";
import {
  GRAPH_DRIVER_AUTO,
  GRAPH_EXECUTION_RESOLVER_KEY,
  GRAPH_NATIVE_FEATURE_KEYS,
  GraphExecutionResolverRegistry,
  assertSafeGraphExecutionKeys,
  isGraphNativeFeatureBag,
  isGraphWorkflowDocumentShape,
  mergeGraphNativeFeatures,
} from "../../shared/graph";
import { GraphExecutionError } from "../errors";
import { DEFAULT_PINNING_METADATA } from "../pinning/GraphPinningMetadata";
import { graphNodeConfig } from "../../node/base";

/**
 * @description Default timeout, in milliseconds, applied to a single resolver evaluation.
 * @summary A resolver that does not settle within this window fails closed (or falls back when
 * `fallback: "default"` is configured). Override per admission with `timeoutMs`.
 * @constant {number}
 */
export const GRAPH_EXECUTION_RESOLVER_TIMEOUT_MS = 100;

/** One request to resolve a workflow's execution selection at admission. */
export interface ResolveGraphExecutionInput {
  /** The canonical document being admitted. */
  document: GraphWorkflowDocument;
  /** Workflow id (defaults to `document.id || document.name`). */
  workflowId?: string;
  /** Run id, when the facade has already assigned one. */
  runId?: string;
  /** Operator per-run override (`GraphExecutionOptions.driver`). */
  overrideDriver?: GraphConfiguredDriverId;
  /** The deployment default driver id (`GRAPH_BACKEND_ENGINE`). */
  deploymentDefault: GraphConfiguredDriverId;
  /** Read-only process environment for resolver use. */
  env?: Readonly<Record<string, string | undefined>>;
  /** Deployment environment name, when known. */
  environment?: string;
  /** Tenant/owner hint, when known. */
  tenant?: string;
  /** Resolver timeout in milliseconds. */
  timeoutMs?: number;
  /** The known driver allowlist, when the caller wants early unknown-detection. */
  knownDrivers?: ReadonlySet<string>;
}

/**
 * @description The resolved execution selection recorded on a run.
 * @summary Produced once at admission by {@link resolveGraphExecution}; carries
 * the requested driver, source, fallback policy, resolved native profile and
 * feature set, and the resolved observability/sample-rate/replay/cache-ledger/
 * pinning/concurrency selectors. The engine propagates the applied selectors to
 * the selected backend and records them on the run.
 * @interface GraphExecutionSelection
 */
export interface GraphExecutionSelection {
  /** Requested driver id after `auto` expansion (never `auto`). */
  requestedEngineId: GraphConfiguredDriverId;
  /** The source that supplied the driver. */
  source: GraphExecutionResolutionSource;
  /** Admission fallback policy. */
  fallback: GraphExecutionFallback;
  /** The native profile (defaults to `native-balanced`). */
  profile: GraphNativeProfile;
  /** The fully-resolved native feature set. */
  nativeFeatures: GraphNativeDriverFeatures;
  /** Workflow observability selection, when declared; propagated to backends per run. */
  observability?: GraphObservabilitySelection;
  /** Run concurrency ceiling, when declared. */
  concurrency?: number;
  /** Replay selector, when declared; `false` skips replay snapshots in the Mastra backend. */
  replay?: boolean;
  /** Cache-ledger selector, when declared; `false` skips cache ledger recording in the Mastra backend. */
  cacheLedger?: boolean;
  /**
   * Pinning selector, when declared; `false` suppresses pin reads and auto-pin
   * writes. Resolving to `false` fails with `GRAPH_DRIVER_FEATURE_UNSUPPORTED`
   * (`unsupported: ["pinning"]`) when the document declares pinnable nodes.
   */
  pinning?: boolean;
  /** Unknown C2-ish native keys that were ignored (one event per key). */
  ignoredKeys: string[];
  /** Whether the admission fallback policy supplied the deployment default. */
  fallbackUsed: boolean;
}

/** A literal record read from `document.settings.execution`. */
interface ExecutionRecord {
  config?: import("../../shared/graph").GraphExecutionConfig;
  snapshot?: GraphExecutionSnapshot;
  hasResolverRef: boolean;
}

/**
 * @description Reads and normalises `document.settings.execution`.
 * @summary A `{ "$resolver": ref }` record is resolved through the process-local registry; an absent class
 * falls back to the persisted snapshot and then the deployment default. A plain literal record is treated as
 * the authored decorator selection with the record itself as the snapshot fallback.
 * @param {GraphWorkflowDocument} document - The canonical workflow document being admitted.
 * @param {object} registry - The resolver registry class (static `get`) to look up references in.
 * @returns {ExecutionRecord} The normalized config/snapshot record and whether it held a resolver reference.
 */
function readExecutionRecord(
  document: GraphWorkflowDocument,
  registry: typeof GraphExecutionResolverRegistry
): ExecutionRecord {
  const raw = document.settings?.["execution"];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { hasResolverRef: false };
  const record = raw as Record<string, unknown>;
  const ref = record[GRAPH_EXECUTION_RESOLVER_KEY];
  if (typeof ref === "string") {
    const config = registry.get(ref);
    const snapshot = record["snapshot"];
    return {
      ...(config ? { config } : {}),
      ...(snapshot && typeof snapshot === "object" && !Array.isArray(snapshot)
        ? { snapshot: snapshot as GraphExecutionSnapshot }
        : {}),
      hasResolverRef: true,
    };
  }
  // A plain literal record is the authored decorator selection: treat its
  // fields as decorator literals (source `decorator`) with the same record as
  // the snapshot fallback.
  return {
    config: record as unknown as import("../../shared/graph").GraphExecutionConfig,
    snapshot: record as GraphExecutionSnapshot,
    hasResolverRef: false,
  };
}

/**
 * @description Races a possibly-async value against a timeout.
 * @template T The resolved value type.
 * @param {T | Promise<T>} value - The literal value or promise to settle.
 * @param {number} timeoutMs - Maximum time to wait for a promise, in milliseconds.
 * @param {string} label - Resolver label included in the timeout error message.
 * @returns {Promise<T>} The settled value.
 * @throws {Error} When the promise does not settle within `timeoutMs`.
 */
async function withTimeout<T>(
  value: T | Promise<T>,
  timeoutMs: number,
  label: string
): Promise<T> {
  if (!value || typeof (value as Promise<T>).then !== "function") {
    return value;
  }
  const promise = value as Promise<T>;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out`)), timeoutMs);
    timer.unref?.();
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

interface FieldResolution<T> {
  value: T | undefined;
  source: GraphExecutionResolutionSource;
  failed: boolean;
}

/**
 * @description Resolves one literal-or-resolver field.
 * @summary A literal is honoured from the decorator, a resolver is evaluated once, and `undefined`/`null`
 * falls through to the persisted snapshot and then the deployment default. A resolver failure is reported
 * with `failed: true` so the caller can apply the fallback policy.
 * @template T The resolved field type.
 * @param {GraphExecutionValueOrResolver<T> | undefined} field - The decorator-authored literal or resolver.
 * @param {T | undefined} snapshotValue - The persisted literal snapshot value, when any.
 * @param {GraphExecutionResolutionContext} context - The read-only resolution context passed to resolvers.
 * @param {number} timeoutMs - Timeout applied to a resolver evaluation, in milliseconds.
 * @param {string} fieldName - Field name used in timeout and error labels.
 * @returns {Promise<FieldResolution<T>>} The resolved value, its source, and whether the resolver failed.
 */
async function resolveField<T>(
  field: GraphExecutionValueOrResolver<T> | undefined,
  snapshotValue: T | undefined,
  context: GraphExecutionResolutionContext,
  timeoutMs: number,
  fieldName: string
): Promise<FieldResolution<T>> {
  if (typeof field === "function") {
    try {
      const resolved = await withTimeout(
        (field as (ctx: GraphExecutionResolutionContext) => T | null | undefined | Promise<T | null | undefined>)(
          context
        ),
        timeoutMs,
        `${fieldName} resolver`
      );
      if (resolved !== undefined && resolved !== null) {
        return { value: resolved, source: "decorator", failed: false };
      }
    } catch {
      return { value: undefined, source: "decorator", failed: true };
    }
    if (snapshotValue !== undefined) {
      return { value: snapshotValue, source: "snapshot", failed: false };
    }
    return { value: undefined, source: "deployment", failed: false };
  }
  if (field !== undefined) {
    return { value: field, source: "decorator", failed: false };
  }
  if (snapshotValue !== undefined) {
    return { value: snapshotValue, source: "snapshot", failed: false };
  }
  return { value: undefined, source: "deployment", failed: false };
}

const NATIVE_PROFILES: ReadonlySet<string> = new Set([
  "native-balanced",
  "native-throughput",
]);
const OBSERVABILITY_LEVELS: ReadonlySet<string> = new Set([
  "off",
  "sampled",
  "full",
]);

/**
 * @description Collects unknown top-level native feature keys.
 * @summary Unknown keys are ignored by the selected driver and reported with one `CONFIG_IGNORED` event each.
 * @param {unknown} value - The candidate native feature override.
 * @returns {string[]} The top-level keys not recognised in {@link GRAPH_NATIVE_FEATURE_KEYS}.
 */
function ignoredNativeKeys(value: unknown): string[] {
  if (!isGraphNativeFeatureBag(value)) return [];
  return Object.keys(value).filter((key) => !GRAPH_NATIVE_FEATURE_KEYS.includes(key));
}

/**
 * @description Returns whether a document node declares pinnable metadata (`@pinnable`).
 * @param {object} node - The node instance to inspect.
 * @returns {boolean} `true` when the node's merged pinning metadata enables pinning.
 */
function nodeDeclaresPinning(
  node: GraphWorkflowDocument["nodes"][number]
): boolean {
  const raw = (node.metadata as Record<string, unknown> | undefined)?.[
    "pinnable"
  ];
  if (!raw) return false;
  const merged =
    typeof raw === "object" && raw !== null
      ? { ...DEFAULT_PINNING_METADATA, ...(raw as Record<string, unknown>) }
      : { ...DEFAULT_PINNING_METADATA };
  return merged.enabled === true && merged.strategy !== "disabled";
}

/**
 * @description Returns whether a document declares any pinnable node under its
 * effective pinning configuration.
 * @summary Inspects the document recursively, descending into nested loop bodies,
 * errorBoundary `try`/`catch`/`finally` bodies, and inline sub-workflow child
 * documents carried on `core.flow.executeSubWorkflow` nodes while guarding
 * against cycles. A node is assessed from its effective `@pinnable` config —
 * document metadata merged over `DEFAULT_PINNING_METADATA` — and counts as
 * pinnable when `enabled` is `true` and `strategy` is not `disabled`. Only
 * inline `workflow` documents are traversed; `workflowId` references are left
 * to the engine's asynchronous plan-tree pinning guard, which also covers
 * manifest-declared pinning metadata. Used at admission to reject a top-level
 * `pinning: false` selector for documents that declare pinnable nodes.
 * @param {GraphWorkflowDocument} document - The canonical workflow document.
 * @param {WeakSet<GraphWorkflowDocument>} [visited] - Documents already inspected.
 * @returns {boolean} `true` when at least one node in the document tree enables pinning.
 */
function documentHasPinnableNodes(
  document: GraphWorkflowDocument,
  visited: WeakSet<GraphWorkflowDocument> = new WeakSet()
): boolean {
  if (visited.has(document)) return false;
  visited.add(document);
  for (const node of document.nodes ?? []) {
    if (nodeDeclaresPinning(node)) return true;
    const loopBody = node.loop?.body;
    if (loopBody && documentHasPinnableNodes(loopBody, visited)) return true;
    const boundary = node.errorBoundary;
    for (const body of [boundary?.try, boundary?.catch, boundary?.finally]) {
      if (body && documentHasPinnableNodes(body, visited)) return true;
    }
    const inlineWorkflow = graphNodeConfig(node)?.["workflow"];
    if (
      node.kind === "core.flow.executeSubWorkflow" &&
      isGraphWorkflowDocumentShape(inlineWorkflow) &&
      documentHasPinnableNodes(
        inlineWorkflow as unknown as GraphWorkflowDocument,
        visited
      )
    ) {
      return true;
    }
  }
  return false;
}

/**
 * @description Enforces the C0/C1/C3 classification for the resolved native feature set.
 * @summary A correctness-mandatory (`C0`) toggle can never be disabled and an unimplemented (`C3`)
 * scheduler/checkpoint request fails closed. A C1 key the driver cannot honour also fails closed; the pin
 * toggles (`DCFG-8/9/10`) may only be skipped when the workflow declares no pinnable nodes.
 * @param {GraphNativeDriverFeatures} features - The fully-merged native feature set to validate.
 * @param {GraphWorkflowDocument} document - The canonical workflow document, inspected for pinnable nodes.
 * @returns {void}
 * @throws {GraphExecutionError} `GRAPH_DRIVER_FEATURE_UNSUPPORTED` when any requested toggle cannot be honoured.
 */
function assertNativeFeaturesHonoured(
  features: GraphNativeDriverFeatures,
  document: GraphWorkflowDocument
): void {
  const rejected: string[] = [];
  if (features.values.validateOutputs === false) rejected.push("values.validateOutputs");
  if (features.values.binaryRefs === false) rejected.push("values.binaryRefs");
  if (features.abort.poll === false) rejected.push("abort.poll");
  if (features.auth.propagate === false) rejected.push("auth.propagate");
  if (features.budget === false) rejected.push("budget");
  if (features.scheduler.kind !== "layered") rejected.push("scheduler.kind");
  if (features.checkpoint.mode !== "none") rejected.push("checkpoint.mode");
  if (!["full", "coalesced", "terminal"].includes(features.events.mode)) {
    rejected.push("events.mode");
  }
  if (!["full", "capped", "metadata"].includes(features.events.outputPayloads)) {
    rejected.push("events.outputPayloads");
  }
  if (!["full", "terminal", "none"].includes(features.events.retainInResult)) {
    rejected.push("events.retainInResult");
  }
  if (features.pinning.writes !== "auto" && features.pinning.writes !== "off") {
    rejected.push("pinning.writes");
  }
  if (typeof features.plan.cache !== "boolean") {
    rejected.push("plan.cache");
  }
  if (
    typeof features.events.coalesceWindowMs !== "number" ||
    !Number.isFinite(features.events.coalesceWindowMs) ||
    features.events.coalesceWindowMs < 0
  ) {
    rejected.push("events.coalesceWindowMs");
  }
  if (
    typeof features.scheduler.concurrency !== "number" ||
    !Number.isFinite(features.scheduler.concurrency) ||
    features.scheduler.concurrency <= 0
  ) {
    rejected.push("scheduler.concurrency");
  }
  if (documentHasPinnableNodes(document)) {
    if (features.pinning.reads === false) rejected.push("pinning.reads");
    if (features.pinning.fingerprints === false) rejected.push("pinning.fingerprints");
    if (features.pinning.writes === "off") rejected.push("pinning.writes");
  }
  if (rejected.length > 0) {
    throw new GraphExecutionError(
      `The native driver cannot honour the requested feature toggle(s): ${rejected.join(
        ", "
      )}`,
      "GRAPH_DRIVER_FEATURE_UNSUPPORTED",
      { unsupported: rejected }
    );
  }
}

/**
 * @description Resolves a workflow's execution selection exactly once at admission.
 * @summary Rejects prototype-polluting keys in `settings.execution` before any resolver runs, applies the
 * fixed precedence — per-run override, decorator resolver, persisted literal snapshot, then deployment
 * default — expands `"auto"`, validates the selector/profile/observability/sample-rate/concurrency/replay/
 * cache-ledger/pinning selectors, merges the native profile and override, and fails closed on any
 * unsupported C0/C1/C2 request. `observabilitySampleRate` must be a finite number in `[0,1]`; any other
 * value fails with `GRAPH_DRIVER_INVALID_SELECTOR`. A top-level `pinning: false` fails closed with
 * `GRAPH_DRIVER_FEATURE_UNSUPPORTED` (`unsupported: ["pinning"]`) when the document declares pinnable nodes
 * (`DCFG-8` contract), otherwise it resolves. Pure apart from resolver evaluation; never mutates the
 * document.
 * @param {ResolveGraphExecutionInput} input - The document, override, deployment default, environment, and limits.
 * @returns {Promise<GraphExecutionSelection>} The resolved driver, profile, native features, and source.
 * @throws {GraphExecutionError} `GRAPH_DRIVER_INVALID_SELECTOR` (including a non-finite or
 *   out-of-range `observabilitySampleRate`), `GRAPH_DRIVER_RESOLVER_FAILED`, `GRAPH_DRIVER_UNKNOWN`, or
 *   `GRAPH_DRIVER_FEATURE_UNSUPPORTED` (including `pinning: false` when the document declares pinnable
 *   nodes).
 * @example
 * ```ts
 * import { resolveGraphExecution } from "@decaf-ts/as-graph";
 * const selection = await resolveGraphExecution({
 *   document,
 *   deploymentDefault: "local",
 * });
 * ```
 * @mermaid
 * %%{init: {"theme":"base","themeVariables":{"actorBkg":"#eef4ff","actorBorder":"#a9c4f5","actorTextColor":"#1f2937","activationBkgColor":"#eef4ff","activationBorderColor":"#a9c4f5","signalColor":"#1f2937","signalTextColor":"#1f2937"}}}%%
 * sequenceDiagram
 *   autonumber
 *   participant Caller as Facade
 *   participant Resolve as resolveGraphExecution
 *   participant Registry as GraphExecutionResolverRegistry
 *   participant Resolver as Host resolver
 *   Caller->>Resolve: resolveGraphExecution(input)
 *   activate Resolve
 *   Resolve->>Registry: get($resolver ref)
 *   activate Registry
 *   Registry-->>Resolve: config or undefined
 *   deactivate Registry
 *   alt per-run override supplied
 *     Resolve->>Resolve: source = override
 *   else decorator driver resolver
 *     Resolve->>Resolver: resolver(context)
 *     activate Resolver
 *     alt resolver resolves a value
 *       Resolver-->>Resolve: driver id
 *       deactivate Resolver
 *     else resolver throws or times out
 *       Resolver-->>Resolve: error
 *       deactivate Resolver
 *       alt fallback = strict
 *         Resolve-->>Caller: throw GRAPH_DRIVER_RESOLVER_FAILED
 *       else fallback = default
 *         Resolve->>Resolve: use deployment default, fallbackUsed = true
 *       end
 *     end
 *   else literal decorator, snapshot, or deployment default
 *     Resolve->>Resolve: apply precedence
 *   end
 *   Resolve->>Resolve: validate selector and expand "auto"
 *   alt unknown driver
 *     Resolve-->>Caller: throw GRAPH_DRIVER_UNKNOWN
 *   else merge profile and native features
 *     Resolve->>Resolve: assertNativeFeaturesHonoured(...)
 *     alt C0/C1 toggle rejected
 *       Resolve-->>Caller: throw GRAPH_DRIVER_FEATURE_UNSUPPORTED
 *     else all toggles honoured
 *       Resolve-->>Caller: GraphExecutionSelection
 *     end
 *   end
 *   deactivate Resolve
 */
export async function resolveGraphExecution(
  input: ResolveGraphExecutionInput
): Promise<GraphExecutionSelection> {
  // Reject prototype-polluting keys in the untrusted execution record before
  // any resolver runs or the native feature merge reads it.
  assertSafeGraphExecutionKeys(
    input.document.settings?.["execution"],
    "settings.execution"
  );
  const workflowId = input.workflowId ?? input.document.id ?? input.document.name;
  const timeoutMs = input.timeoutMs ?? GRAPH_EXECUTION_RESOLVER_TIMEOUT_MS;
  const registry = GraphExecutionResolverRegistry;
  const record = readExecutionRecord(input.document, registry);
  const config = record.config;
  const snapshot = record.snapshot;
  const context: GraphExecutionResolutionContext = {
    workflowId,
    document: input.document,
    ...(input.runId ? { runId: input.runId } : {}),
    ...(input.tenant ? { tenant: input.tenant } : {}),
    ...(input.environment ? { environment: input.environment } : {}),
    deploymentDefault: input.deploymentDefault,
    env: input.env ?? {},
  };

  // Resolve the fallback policy first: it governs how a driver-resolver failure
  // is handled. It is itself a literal/resolver with the same fall-through.
  const fallbackResolution = await resolveField<GraphExecutionFallback>(
    config?.fallback,
    snapshot?.fallback,
    context,
    timeoutMs,
    "fallback"
  );
  const fallback: GraphExecutionFallback =
    fallbackResolution.value === "default" ? "default" : "strict";

  let fallbackUsed = false;
  let driverResolution: FieldResolution<GraphConfiguredDriverId>;
  let source: GraphExecutionResolutionSource;
  let requestedEngineId: GraphConfiguredDriverId;
  if (input.overrideDriver !== undefined) {
    requestedEngineId = input.overrideDriver;
    source = "override";
  } else {
    driverResolution = await resolveField<GraphConfiguredDriverId>(
      config?.driver,
      snapshot?.driver,
      context,
      timeoutMs,
      "driver"
    );
    if (driverResolution.failed) {
      if (fallback === "default") {
        requestedEngineId = input.deploymentDefault;
        source = "deployment";
        fallbackUsed = true;
      } else {
        throw new GraphExecutionError(
          `The execution driver resolver for workflow '${workflowId}' failed`,
          "GRAPH_DRIVER_RESOLVER_FAILED",
          { workflowId }
        );
      }
    } else {
      source = driverResolution.source;
      const value = driverResolution.value ?? input.deploymentDefault;
      if (typeof value !== "string" || value.trim() === "") {
        throw new GraphExecutionError(
          `The execution driver selector for workflow '${workflowId}' must be a non-empty string`,
          "GRAPH_DRIVER_INVALID_SELECTOR",
          { workflowId, selector: value as unknown }
        );
      }
      requestedEngineId = value;
    }
  }

  if (typeof requestedEngineId !== "string" || requestedEngineId.trim() === "") {
    throw new GraphExecutionError(
      `The execution driver selector for workflow '${workflowId}' must be a non-empty string`,
      "GRAPH_DRIVER_INVALID_SELECTOR",
      { workflowId, selector: requestedEngineId as unknown }
    );
  }
  if (requestedEngineId === GRAPH_DRIVER_AUTO) {
    requestedEngineId = input.deploymentDefault;
  }
  if (
    input.knownDrivers &&
    !input.knownDrivers.has(requestedEngineId) &&
    requestedEngineId !== input.deploymentDefault
  ) {
    throw new GraphExecutionError(
      `Unknown graph execution driver '${requestedEngineId}' for workflow '${workflowId}'`,
      "GRAPH_DRIVER_UNKNOWN",
      { workflowId, driver: requestedEngineId, known: [...input.knownDrivers] }
    );
  }

  const resolveSelectionField = async <T>(
    field: GraphExecutionValueOrResolver<T> | undefined,
    snapshotValue: T | undefined,
    fieldName: string
  ): Promise<FieldResolution<T>> => {
    const resolution = await resolveField<T>(
      field,
      snapshotValue,
      context,
      timeoutMs,
      fieldName
    );
    if (!resolution.failed) return resolution;
    if (fallback === "default") {
      fallbackUsed = true;
      return snapshotValue !== undefined
        ? { value: snapshotValue, source: "snapshot", failed: true }
        : { value: undefined, source: "deployment", failed: true };
    }
    throw new GraphExecutionError(
      `The ${fieldName} resolver for workflow '${workflowId}' failed`,
      "GRAPH_DRIVER_RESOLVER_FAILED",
      { workflowId, field: fieldName }
    );
  };

  const profileResolution = await resolveSelectionField<GraphNativeProfile>(
    config?.profile,
    snapshot?.profile,
    "profile"
  );
  const profileValue = profileResolution.value ?? "native-balanced";
  if (typeof profileValue !== "string" || !NATIVE_PROFILES.has(profileValue)) {
    throw new GraphExecutionError(
      `Unknown native driver profile '${String(profileValue)}' for workflow '${workflowId}'`,
      "GRAPH_DRIVER_INVALID_SELECTOR",
      { workflowId, profile: profileValue }
    );
  }
  const profile = profileValue as GraphNativeProfile;

  const observabilityResolution = await resolveSelectionField<GraphObservabilityLevel>(
    config?.observability,
    snapshot?.observability,
    "observability"
  );
  let sampleRate: number | undefined;
  if (
    observabilityResolution.value !== undefined ||
    config?.observabilitySampleRate !== undefined ||
    snapshot?.observabilitySampleRate !== undefined
  ) {
    const rateResolution = await resolveSelectionField<number>(
      config?.observabilitySampleRate,
      snapshot?.observabilitySampleRate,
      "observabilitySampleRate"
    );
    if (rateResolution.value !== undefined) {
      const value = rateResolution.value;
      if (
        typeof value !== "number" ||
        !Number.isFinite(value) ||
        value < 0 ||
        value > 1
      ) {
        throw new GraphExecutionError(
          `The observabilitySampleRate selector for workflow '${workflowId}' must be a finite number between 0 and 1`,
          "GRAPH_DRIVER_INVALID_SELECTOR",
          { workflowId, observabilitySampleRate: value }
        );
      }
      sampleRate = value;
    }
  }
  let observability: GraphExecutionSelection["observability"];
  if (observabilityResolution.value !== undefined) {
    const level = observabilityResolution.value as unknown;
    if (typeof level !== "string" || !OBSERVABILITY_LEVELS.has(level)) {
      throw new GraphExecutionError(
        `Unknown observability level '${String(level)}' for workflow '${workflowId}'`,
        "GRAPH_DRIVER_INVALID_SELECTOR",
        { workflowId, observability: level }
      );
    }
    observability = {
      level: level as GraphObservabilityLevel,
      ...(sampleRate !== undefined ? { sampleRate } : {}),
    };
  }

  const nativeResolution = await resolveSelectionField<GraphNativeDriverFeaturesInput>(
    config?.native,
    snapshot?.native,
    "native"
  );
  const nativeOverride =
    nativeResolution.value && typeof nativeResolution.value === "object"
      ? nativeResolution.value
      : undefined;
  const nativeFeatures = mergeGraphNativeFeatures(profile, nativeOverride);
  assertNativeFeaturesHonoured(nativeFeatures, input.document);

  const concurrencyResolution = await resolveSelectionField<number | undefined>(
    config?.concurrency,
    snapshot?.concurrency,
    "concurrency"
  );
  let concurrency: number | undefined;
  if (concurrencyResolution.value !== undefined) {
    const value = concurrencyResolution.value;
    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
      throw new GraphExecutionError(
        `The concurrency selector for workflow '${workflowId}' must be a positive number`,
        "GRAPH_DRIVER_INVALID_SELECTOR",
        { workflowId, concurrency: value }
      );
    }
    concurrency = Math.floor(value);
  }

  const replay = await resolveSelectionField<boolean>(
    config?.replay,
    snapshot?.replay,
    "replay"
  );
  const cacheLedger = await resolveSelectionField<boolean>(
    config?.cacheLedger,
    snapshot?.cacheLedger,
    "cacheLedger"
  );
  const pinning = await resolveSelectionField<boolean>(
    config?.pinning,
    snapshot?.pinning,
    "pinning"
  );
  for (const [fieldName, resolution] of [
    ["replay", replay],
    ["cacheLedger", cacheLedger],
    ["pinning", pinning],
  ] as const) {
    if (
      resolution.value !== undefined &&
      typeof resolution.value !== "boolean"
    ) {
      throw new GraphExecutionError(
        `The ${fieldName} selector for workflow '${workflowId}' must be a boolean`,
        "GRAPH_DRIVER_INVALID_SELECTOR",
        { workflowId, [fieldName]: resolution.value }
      );
    }
  }
  if (pinning.value === false && documentHasPinnableNodes(input.document)) {
    throw new GraphExecutionError(
      `The pinning selector for workflow '${workflowId}' cannot be disabled because the workflow declares pinnable nodes`,
      "GRAPH_DRIVER_FEATURE_UNSUPPORTED",
      { unsupported: ["pinning"] }
    );
  }

  const ignoredKeys = ignoredNativeKeys(nativeOverride);

  return {
    requestedEngineId,
    source,
    fallback,
    profile,
    nativeFeatures,
    ...(observability ? { observability } : {}),
    ...(concurrency !== undefined ? { concurrency } : {}),
    ...(replay.value !== undefined ? { replay: replay.value } : {}),
    ...(cacheLedger.value !== undefined ? { cacheLedger: cacheLedger.value } : {}),
    ...(pinning.value !== undefined ? { pinning: pinning.value } : {}),
    ignoredKeys,
    fallbackUsed,
  };
}
