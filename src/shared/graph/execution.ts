/**
 * @module as-graph/shared/execution
 * @summary Hot-swappable driver selection contract (`@driver`/`@config`/`@observability`).
 * @description Frontend-safe types, defaults, profile presets, and the
 * process-local resolver registry that let a workflow declare which execution
 * driver/profile it wants without putting a function or a code string into the
 * canonical {@link GraphWorkflowDocument}. The resolver functions are trusted
 * host code registered here; the document stores only a `{ "$resolver": "<ref>" }`
 * record plus a JSON-safe literal snapshot fallback.
 */

import { isGraphUnsafeObjectKey, type GraphJsonValue } from "./document/GraphJsonValue";
import { GraphExecutionError } from "../../engine/errors";

/**
 * Identifier of an execution driver. `local`/`native`, `mastra`, and `dagster`
 * are the built-in drivers; `auto` defers to the deployment default.
 */
export type GraphConfiguredDriverId = string;

/** The literal `auto` selector: "use the deployment default, then eligibility". */
export const GRAPH_DRIVER_AUTO = "auto" as const;

/** The built-in driver ids the host can register. */
export type GraphBuiltInDriverId = "local" | "mastra" | "dagster";

/**
 * The native driver profiles. `native-balanced` (the default) preserves today's
 * `local` behaviour; `native-throughput` is the lean profile. The driver id
 * stays `local`; `native` is the profile.
 */
export type GraphNativeProfile = "native-balanced" | "native-throughput";

/** Observability levels accepted by `@observability`. */
export type GraphObservabilityLevel = "off" | "sampled" | "full";

/**
 * Admission-time fallback policy. `strict` (default) fails closed when the
 * requested driver cannot run the workflow; `default` may admit the run on the
 * deployment default driver and records a `GRAPH_DRIVER_FALLBACK_USED` event.
 */
export type GraphExecutionFallback = "strict" | "default";

/** Event-emission mode (`DCFG-1`). */
export type GraphNativeEventMode = "full" | "coalesced" | "terminal";

/** Output-payload projection for `NODE_OUTPUT` events (`DCFG-4`). */
export type GraphNativeOutputPayloads = "full" | "capped" | "metadata";

/** Event retention mode for `GraphExecutionResult.events` (`DCFG-5`). */
export type GraphNativeRetainInResult = "full" | "terminal" | "none";

/** Scheduler kind (`DCFG-11`). */
export type GraphNativeSchedulerKind = "layered" | "eager";

/** Checkpoint mode (`DCFG-13`). */
export type GraphNativeCheckpointMode = "none" | "layer" | "node";

/** Pin write/auto-pin policy (`DCFG-10`). */
export type GraphNativePinWrites = "auto" | "off";

/**
 * The `native` driver's full feature surface (`DCFG-1`…`DCFG-20`). Defaults
 * preserve the current `local` behaviour. Mandatory (`C0`) toggles — output
 * validation/binary refs, abort polling, auth propagation, execution budgets —
 * can never be disabled; a document that tries fails closed with
 * `GRAPH_DRIVER_FEATURE_UNSUPPORTED`.
 */
export interface GraphNativeDriverFeatures {
  /** `DCFG-1`: node/edge lifecycle event volume. */
  events: {
    mode: GraphNativeEventMode;
    /** `DCFG-2`: coalesced flush window in ms (0 = flush at layer boundary). */
    coalesceWindowMs: number;
    /** `DCFG-3`: emit `EDGE_STATE_CHANGED`/`EDGE_VALUE_ROUTED`. */
    edgeEvents: boolean;
    /** `DCFG-4`: `NODE_OUTPUT` payload projection. */
    outputPayloads: GraphNativeOutputPayloads;
    /** `DCFG-5`: events copied into `GraphExecutionResult.events`. */
    retainInResult: GraphNativeRetainInResult;
  };
  /** `DCFG-6`/`DCFG-7`: per-node spans and metrics. */
  telemetry: {
    /** `DCFG-6`: wrap each node execution in a `graph.node` span. */
    spans: boolean;
    /** `DCFG-7`: record the per-node duration metric. */
    metrics: boolean;
  };
  /** `DCFG-8`/`DCFG-9`/`DCFG-10`: pin read/fingerprint/write cadence (C1). */
  pinning: {
    /** `DCFG-8`: read pinned values before executing a node. */
    reads: boolean;
    /** `DCFG-9`: compute dependency fingerprints for pin lookup. */
    fingerprints: boolean;
    /** `DCFG-10`: auto-pin completed nodes (`auto`) or leave writes off (`off`). */
    writes: GraphNativePinWrites;
  };
  /** `DCFG-11`/`DCFG-12`: scheduling and in-flight node ceiling. */
  scheduler: {
    /** `DCFG-11`: node scheduling strategy; only `layered` is supported. */
    kind: GraphNativeSchedulerKind;
    /** `DCFG-12`: maximum concurrent node executions within a layer. */
    concurrency: number;
  };
  /** `DCFG-13`: optional mid-run checkpoint. */
  checkpoint: {
    /** `DCFG-13`: checkpoint cadence; only `none` is implemented. */
    mode: GraphNativeCheckpointMode;
  };
  /** `DCFG-15`: per-node run logger construction. */
  logging: {
    /** `DCFG-15`: build a per-node attributed run logger on `ctx.logger` access. */
    runLogger: boolean;
  };
  /** `DCFG-16`: per-plan edge/port index caching and shared stateless collaborators. */
  plan: {
    /** `DCFG-16`: cache per-plan edge/port indexes; `false` rebuilds them per use. */
    cache: boolean;
  };
  /** `DCFG-17`: capture the stack in failure payloads. */
  errorPayload: {
    /** `DCFG-17`: include `stack` on serialized error payloads. */
    stack: boolean;
  };
  /** `DCFG-14` (C0): output validation and binary reference handling. */
  values: {
    /** `DCFG-14` (C0): validate node outputs against manifest output ports. */
    validateOutputs: boolean;
    /** `DCFG-14` (C0): materialize and route binary references. */
    binaryRefs: boolean;
  };
  /** `DCFG-18` (C0): abort/cancel polling. */
  abort: {
    /** `DCFG-18` (C0): poll the run abort signal between nodes. */
    poll: boolean;
  };
  /** `DCFG-19` (C0): principal propagation into contexts and child runs. */
  auth: {
    /** `DCFG-19` (C0): propagate the authenticated principal into contexts and child runs. */
    propagate: boolean;
  };
  /** `DCFG-20` (C0): loop/foreach/depth/child-run execution budgets. */
  budget: boolean;
}

/** A partial override of the native feature surface. */
export type GraphNativeDriverFeaturesInput = {
  [K in keyof GraphNativeDriverFeatures]?: Partial<GraphNativeDriverFeatures[K]>;
};

/** `C0` — correctness-mandatory; a workflow may not disable it. */
export const GRAPH_NATIVE_MANDATORY_KEYS: readonly string[] = [
  "values.validateOutputs",
  "values.binaryRefs",
  "abort.poll",
  "auth.propagate",
  "budget",
];

/**
 * Defaults for every native feature toggle: the pre-declaration behaviour of the
 * `local` driver. `native-balanced` is exactly this set.
 */
export const DEFAULT_GRAPH_NATIVE_FEATURES: Readonly<GraphNativeDriverFeatures> =
  Object.freeze<GraphNativeDriverFeatures>({
    events: {
      mode: "full",
      coalesceWindowMs: 0,
      edgeEvents: true,
      outputPayloads: "full",
      retainInResult: "full",
    },
    telemetry: { spans: true, metrics: true },
    pinning: { reads: true, fingerprints: true, writes: "auto" },
    scheduler: { kind: "layered", concurrency: 4 },
    checkpoint: { mode: "none" },
    logging: { runLogger: true },
    plan: { cache: true },
    errorPayload: { stack: true },
    values: { validateOutputs: true, binaryRefs: true },
    abort: { poll: true },
    auth: { propagate: true },
    budget: true,
  });

/**
 * The `native-throughput` lean profile. It keeps every correctness-mandatory
 * toggle on and trims observability/event volume, so a workflow that opts in
 * explicitly gets the lean path while the default stays behaviour-preserving.
 */
export const NATIVE_THROUGHPUT_FEATURES: Readonly<GraphNativeDriverFeatures> =
  Object.freeze<GraphNativeDriverFeatures>({
    ...DEFAULT_GRAPH_NATIVE_FEATURES,
    events: {
      ...DEFAULT_GRAPH_NATIVE_FEATURES.events,
      mode: "terminal",
      edgeEvents: false,
      outputPayloads: "metadata",
      retainInResult: "terminal",
    },
    telemetry: { spans: false, metrics: false },
    logging: { runLogger: false },
    errorPayload: { stack: false },
  });

/**
 * Returns the frozen feature preset for a named native profile.
 *
 * @param {GraphNativeProfile} profile - The profile whose preset to return.
 * @returns {Readonly<GraphNativeDriverFeatures>} The `native-throughput` preset, or the `native-balanced` default preset.
 */
export function graphNativeProfilePreset(
  profile: GraphNativeProfile
): Readonly<GraphNativeDriverFeatures> {
  return profile === "native-throughput"
    ? NATIVE_THROUGHPUT_FEATURES
    : DEFAULT_GRAPH_NATIVE_FEATURES;
}

/**
 * Deep-merges a partial feature override over a native profile preset.
 *
 * @summary Starts from the named profile preset, rejects prototype-polluting keys before merging, and
 * ignores unknown top-level keys and non-object section values.
 * @param {GraphNativeProfile} [profile] - The base profile; defaults to `native-balanced`.
 * @param {GraphNativeDriverFeaturesInput} [override] - Partial per-section overrides; unknown keys and non-object values are ignored.
 * @returns {GraphNativeDriverFeatures} A mutable copy of the preset with the override applied.
 * @throws {GraphExecutionError} `GRAPH_DRIVER_INVALID_SELECTOR` when the override contains an unsafe key (`__proto__`, `constructor`, or `prototype`) at any depth.
 */
export function mergeGraphNativeFeatures(
  profile: GraphNativeProfile | undefined,
  override: GraphNativeDriverFeaturesInput | undefined
): GraphNativeDriverFeatures {
  const base = graphNativeProfilePreset(profile ?? "native-balanced");
  const merged: GraphNativeDriverFeatures = {
    events: { ...base.events },
    telemetry: { ...base.telemetry },
    pinning: { ...base.pinning },
    scheduler: { ...base.scheduler },
    checkpoint: { ...base.checkpoint },
    logging: { ...base.logging },
    plan: { ...base.plan },
    errorPayload: { ...base.errorPayload },
    values: { ...base.values },
    abort: { ...base.abort },
    auth: { ...base.auth },
    budget: base.budget,
  };
  if (!override) return merged;
  assertSafeGraphExecutionKeys(override, "native");
  if (!isGraphNativeFeatureBag(override)) return merged;
  for (const [key, value] of Object.entries(override)) {
    if (value === undefined) continue;
    if (!GRAPH_NATIVE_FEATURE_KEYS.includes(key)) continue;
    if (!Object.prototype.hasOwnProperty.call(merged, key)) continue;
    if (key === "budget") {
      if (typeof value === "boolean") merged.budget = value;
      continue;
    }
    if (!isGraphNativeFeatureBag(value)) continue;
    const target = merged[
      key as keyof Omit<GraphNativeDriverFeatures, "budget">
    ] as unknown as Record<string, unknown>;
    for (const [field, fieldValue] of Object.entries(value)) {
      if (fieldValue === undefined) continue;
      if (!Object.prototype.hasOwnProperty.call(target, field)) continue;
      target[field] = fieldValue;
    }
  }
  return merged;
}

/** A JSON-safe literal snapshot of the execution selection stored on the document. */
export interface GraphExecutionSnapshot {
  /** Literal or serialized driver id (or `"auto"`). */
  driver?: GraphConfiguredDriverId;
  /** Literal native driver profile. */
  profile?: GraphNativeProfile;
  /** Literal admission-time fallback policy. */
  fallback?: GraphExecutionFallback;
  /** Literal workflow observability level. */
  observability?: GraphObservabilityLevel;
  /** Literal sample rate for `observability: "sampled"`. */
  observabilitySampleRate?: number;
  /** Literal run concurrency ceiling. */
  concurrency?: number;
  /** Literal partial override of the native feature surface. */
  native?: GraphNativeDriverFeaturesInput;
  /** Literal replay switch. */
  replay?: boolean;
  /** Literal cache-ledger switch. */
  cacheLedger?: boolean;
  /** Literal pinning switch. */
  pinning?: boolean;
}

/** The literal `$resolver` marker key stored in `settings.execution`. */
export const GRAPH_EXECUTION_RESOLVER_KEY = "$resolver" as const;

/**
 * The JSON-safe record persisted at `document.settings.execution`: either a
 * literal snapshot or a registry reference plus (optionally) a literal snapshot
 * fallback.
 */
export type GraphExecutionDocumentRecord =
  | GraphExecutionSnapshot
  | {
      [GRAPH_EXECUTION_RESOLVER_KEY]: string;
      snapshot?: GraphExecutionSnapshot;
    };

/**
 * Runtime facts a resolver may inspect. No secrets, no live instances. Resolvers
 * are trusted host code evaluated once per run at admission.
 */
export interface GraphExecutionResolutionContext {
  /** Canonical workflow id. */
  workflowId: string;
  /** The canonical document being admitted. */
  document: unknown;
  /** The run id, when the facade already assigned one. */
  runId?: string;
  /** Tenant/owner hint, when known. */
  tenant?: string;
  /** Deployment environment name, when known. */
  environment?: string;
  /** The deployment default driver id (`GRAPH_BACKEND_ENGINE`). */
  deploymentDefault: GraphConfiguredDriverId;
  /** Read-only process environment for operator-controlled rollouts. */
  env: Readonly<Record<string, string | undefined>>;
}

/** A resolver function: pure, side-effect free, optionally async. */
export type GraphExecutionResolver<T> = (
  context: GraphExecutionResolutionContext
) => T | null | undefined | Promise<T | null | undefined>;

/** A literal or a resolver. */
export type GraphExecutionValueOrResolver<T> =
  | T
  | GraphExecutionResolver<T>;

/**
 * The execution configuration authored via `@driver`/`@config`/`@observability`.
 * Every field accepts a literal or a resolver; `@observability(x)` is exactly
 * `@config({ observability: x })`.
 */
export interface GraphExecutionConfig {
  /** Execution configuration schema version (currently `1`). */
  version?: 1;
  /** The driver id (or `auto`) selector. */
  driver?: GraphExecutionValueOrResolver<GraphConfiguredDriverId>;
  /** The native driver profile. */
  profile?: GraphExecutionValueOrResolver<GraphNativeProfile>;
  /** Admission-time fallback policy (never mid-run). */
  fallback?: GraphExecutionValueOrResolver<GraphExecutionFallback>;
  /** Workflow observability level. Resolve-only in v1 (recorded, not applied to backend behaviour). */
  observability?: GraphExecutionValueOrResolver<GraphObservabilityLevel>;
  /** Sample rate for `observability: "sampled"`. Resolve-only in v1. */
  observabilitySampleRate?: GraphExecutionValueOrResolver<number>;
  /** Resolve-only replay/cache-ledger/pinning selectors in v1 (not applied to backend behaviour). */
  replay?: GraphExecutionValueOrResolver<boolean>;
  cacheLedger?: GraphExecutionValueOrResolver<boolean>;
  pinning?: GraphExecutionValueOrResolver<boolean>;
  /** Run concurrency ceiling. */
  concurrency?: GraphExecutionValueOrResolver<number | undefined>;
  /** The full native driver feature bag. */
  native?: GraphExecutionValueOrResolver<GraphNativeDriverFeaturesInput>;
  /** Explicit literal snapshot used when the resolver cannot be reattached. */
  snapshot?: GraphExecutionSnapshot;
}

/** The source that supplied the effective driver selection. */
export type GraphExecutionResolutionSource =
  | "override"
  | "decorator"
  | "snapshot"
  | "deployment";

/**
 * @description Process-local registry of resolver-bearing execution configs.
 * @summary The canonical document never holds a function or code string; it holds a stable reference that
 * resolves here when the workflow class was loaded in this process. When the class is absent in a process
 * (for example a different worker), admission falls back to the persisted literal snapshot and then the
 * deployment default.
 * @class GraphExecutionResolverRegistry
 * @example
 * ```ts
 * import { GraphExecutionResolverRegistry } from "@decaf-ts/as-graph/shared";
 * const ref = GraphExecutionResolverRegistry.refFor("nightly-etl");
 * GraphExecutionResolverRegistry.register(ref, { driver: "local" });
 * const config = GraphExecutionResolverRegistry.get(ref);
 * ```
 */
export class GraphExecutionResolverRegistry {
  private static readonly _cache = new Map<string, GraphExecutionConfig>();

  /**
   * Builds the stable reference for a workflow's execution config.
   *
   * @param {string} workflowTag - The workflow's tag (or id/name fallback).
   * @returns {string} The stable `<workflowTag>:execution` reference.
   */
  static refFor(workflowTag: string): string {
    return `${workflowTag}:execution`;
  }

  /**
   * Registers (or replaces) the execution config under `ref`.
   *
   * @param {string} ref - The stable execution config reference.
   * @param {GraphExecutionConfig} config - The execution configuration to register.
   * @returns {void}
   */
  static register(ref: string, config: GraphExecutionConfig): void {
    GraphExecutionResolverRegistry._cache.set(ref, config);
  }

  /**
   * Resolves a registered execution config, or `undefined` when absent.
   *
   * @param {string} ref - The stable execution config reference.
   * @returns {GraphExecutionConfig | undefined} The registered config, or `undefined` when this process never loaded the workflow class.
   */
  static get(ref: string): GraphExecutionConfig | undefined {
    return GraphExecutionResolverRegistry._cache.get(ref);
  }

  /**
   * Whether an execution config is registered under `ref`.
   *
   * @param {string} ref - The stable execution config reference.
   * @returns {boolean} `true` when a config is registered under `ref`.
   */
  static has(ref: string): boolean {
    return GraphExecutionResolverRegistry._cache.has(ref);
  }

  /**
   * Clears every registered execution config (test isolation).
   *
   * @returns {void}
   */
  static clear(): void {
    GraphExecutionResolverRegistry._cache.clear();
  }
}

/**
 * Returns whether a value is a function (resolver) rather than a literal.
 *
 * @template T The resolved value type of the resolver.
 * @param {GraphExecutionValueOrResolver<T>} [value] - The candidate execution value.
 * @returns {boolean} `true` when `value` is a resolver function.
 */
export function isGraphExecutionResolver<T>(
  value: GraphExecutionValueOrResolver<T> | undefined
): value is GraphExecutionResolver<T> {
  return typeof value === "function";
}

/** The set of recognised native feature top-level keys. */
export const GRAPH_NATIVE_FEATURE_KEYS: readonly string[] = [
  "events",
  "telemetry",
  "pinning",
  "scheduler",
  "checkpoint",
  "logging",
  "plan",
  "errorPayload",
  "values",
  "abort",
  "auth",
  "budget",
];

/**
 * Recursively rejects prototype-polluting keys (`__proto__`, `constructor`,
 * `prototype`) in an execution selection or native feature override before any
 * merge or admission lookup.
 *
 * @param {unknown} value - The value to inspect.
 * @param {string} [path] - Dotted path prefix reported in the error.
 * @param {WeakSet<object>} [seen] - Cycle guard for already-visited objects.
 * @returns {void}
 * @throws {GraphExecutionError} `GRAPH_DRIVER_INVALID_SELECTOR` when an unsafe key is present.
 */
export function assertSafeGraphExecutionKeys(
  value: unknown,
  path = "settings.execution",
  seen: WeakSet<object> = new WeakSet()
): void {
  if (!value || typeof value !== "object") return;
  if (seen.has(value as object)) return;
  seen.add(value as object);
  if (Array.isArray(value)) {
    value.forEach((entry, index) =>
      assertSafeGraphExecutionKeys(entry, `${path}[${index}]`, seen)
    );
    return;
  }
  for (const key of Reflect.ownKeys(value as object)) {
    if (typeof key !== "string") continue;
    if (isGraphUnsafeObjectKey(key)) {
      throw new GraphExecutionError(
        `The graph execution selection contains an unsafe key '${key}' at '${path}'`,
        "GRAPH_DRIVER_INVALID_SELECTOR",
        { key, path }
      );
    }
    const descriptor = Object.getOwnPropertyDescriptor(value as object, key);
    if (!descriptor || !("value" in descriptor)) continue;
    assertSafeGraphExecutionKeys(descriptor.value, `${path}.${key}`, seen);
  }
}

/**
 * Returns whether `value` is a plain object usable as a native feature bag.
 *
 * @param {unknown} value - The candidate value.
 * @returns {boolean} `true` when `value` is a non-null, non-array object.
 */
export function isGraphNativeFeatureBag(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

/**
 * Returns the JSON-safe subset of a snapshot, dropping non-JSON values defensively.
 *
 * @param {GraphExecutionSnapshot | undefined} snapshot - The snapshot to sanitize.
 * @returns {GraphExecutionSnapshot | undefined} The sanitized snapshot, or `undefined` when no field survives.
 */
export function graphExecutionSnapshotOf(
  snapshot: GraphExecutionSnapshot | undefined
): GraphExecutionSnapshot | undefined {
  if (!snapshot) return undefined;
  const result: GraphExecutionSnapshot = {};
  const assign = <K extends keyof GraphExecutionSnapshot>(
    key: K,
    value: GraphExecutionSnapshot[K]
  ): void => {
    if (value !== undefined) result[key] = value;
  };
  assign("driver", typeof snapshot.driver === "string" ? snapshot.driver : undefined);
  assign("profile", snapshot.profile);
  assign("fallback", snapshot.fallback);
  assign("observability", snapshot.observability);
  assign(
    "observabilitySampleRate",
    typeof snapshot.observabilitySampleRate === "number" &&
      Number.isFinite(snapshot.observabilitySampleRate)
      ? snapshot.observabilitySampleRate
      : undefined
  );
  assign(
    "concurrency",
    typeof snapshot.concurrency === "number" && Number.isFinite(snapshot.concurrency)
      ? snapshot.concurrency
      : undefined
  );
  assign("replay", snapshot.replay);
  assign("cacheLedger", snapshot.cacheLedger);
  assign("pinning", snapshot.pinning);
  if (snapshot.native !== undefined) {
    result.native = snapshot.native as GraphJsonValue as never;
  }
  return Object.keys(result).length ? result : undefined;
}
