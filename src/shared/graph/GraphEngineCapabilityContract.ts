/**
 * @module as-graph/shared/graph/GraphEngineCapabilityContract
 * @summary Framework-neutral engine capability manifest contract shared with the UI.
 * @description Defines the serialisable capability rows every engine advertises
 * (`SUPPORTED`, `NOT_SUPPORTED`, `EXTENSION_POINT`) and helpers the backend and
 * frontend use to query them without importing an engine adapter.
 */

/** Verdict an engine advertises for a feature. */
export type GraphEngineFeatureVerdict =
  | "SUPPORTED"
  | "NOT_SUPPORTED"
  | "EXTENSION_POINT";

/** One capability row in an engine manifest. */
export interface GraphEngineFeature {
  /** Feature name, normally one of {@link GRAPH_ENGINE_FEATURE}. */
  feature: string;
  /** Whether the engine supports the feature. */
  verdict: GraphEngineFeatureVerdict;
  /** Optional human-readable qualification. */
  detail?: string;
}

/** Serialisable description of an engine and its capabilities. */
export interface GraphEngineDescriptor {
  /** Stable engine id (e.g. `local`, `mastra`, `dagster`). */
  engineId: string;
  /** Human-readable engine name. */
  displayName: string;
  /** Whether the engine runs in-process. */
  local: boolean;
  /** Pinned upstream engine version. */
  pinnedEngineVersion: string;
  /** Capability rows for this engine. */
  capabilities: GraphEngineFeature[];
}

/** Capability manifest exposed by the backend to the UI. */
export interface GraphEngineCapabilityManifest {
  /** Descriptors for every available engine. */
  engines: GraphEngineDescriptor[];
  /** Engine id used when a request does not select one. */
  defaultEngineId: string;
}

/** Canonical feature names advertised in engine manifests. */
export const GRAPH_ENGINE_FEATURE = {
  codeMode: "codeMode",
  workflowList: "workflowList",
  workflowLookup: "workflowLookup",
  workflowCreate: "workflowCreate",
  workflowUpdate: "workflowUpdate",
  workflowDelete: "workflowDelete",
  workflowRun: "workflowRun",
  workflowResume: "workflowResume",
  pinning: "pinning",
  stepPerNode: "stepPerNode",
  testStep: "testStep",
  credentialProviders: "credentialProviders",
  runEventStream: "runEventStream",
} as const;

/** Union of canonical feature names. */
export type GraphEngineFeatureName =
  (typeof GRAPH_ENGINE_FEATURE)[keyof typeof GRAPH_ENGINE_FEATURE];

/** All valid feature verdicts. */
export const GRAPH_ENGINE_FEATURE_VERDICTS: readonly GraphEngineFeatureVerdict[] =
  ["SUPPORTED", "NOT_SUPPORTED", "EXTENSION_POINT"];

/** Machine-readable shape of the capability manifest (versioned). */
export const GRAPH_ENGINE_CAPABILITY_CONTRACT = {
  version: 1,
  manifest: ["engines", "defaultEngineId"],
  engine: [
    "engineId",
    "displayName",
    "local",
    "pinnedEngineVersion",
    "capabilities",
  ],
  feature: ["feature", "verdict", "detail"],
  verdicts: GRAPH_ENGINE_FEATURE_VERDICTS,
  features: GRAPH_ENGINE_FEATURE,
} as const;

/**
 * Narrows an unknown value to a {@link GraphEngineFeatureVerdict}.
 *
 * @param value - The value to test.
 * @returns `true` when the value is a known verdict.
 */
export function isGraphEngineFeatureVerdict(
  value: unknown
): value is GraphEngineFeatureVerdict {
  return (
    typeof value === "string" &&
    (GRAPH_ENGINE_FEATURE_VERDICTS as readonly string[]).includes(value)
  );
}

/**
 * Finds a capability row on an engine descriptor.
 *
 * @param engine - The engine descriptor (or capabilities-only object).
 * @param feature - The feature name to find.
 * @returns The matching row, or `undefined`.
 */
export function graphEngineFeatureOf(
  engine: Pick<GraphEngineDescriptor, "capabilities"> | undefined,
  feature: string
): GraphEngineFeature | undefined {
  return engine?.capabilities.find((row) => row.feature === feature);
}

/**
 * Returns the verdict an engine advertises for a feature.
 *
 * @param engine - The engine descriptor (or capabilities-only object).
 * @param feature - The feature name to query.
 * @returns The verdict, or `undefined` when the engine does not list it.
 */
export function graphEngineFeatureVerdictOf(
  engine: Pick<GraphEngineDescriptor, "capabilities"> | undefined,
  feature: string
): GraphEngineFeatureVerdict | undefined {
  return graphEngineFeatureOf(engine, feature)?.verdict;
}

/**
 * Reports whether an engine explicitly supports a feature.
 *
 * @param engine - The engine descriptor (or capabilities-only object).
 * @param feature - The feature name to query.
 * @returns `true` only for an explicit `SUPPORTED` verdict.
 */
export function graphEngineSupportsFeature(
  engine: Pick<GraphEngineDescriptor, "capabilities"> | undefined,
  feature: string
): boolean {
  return graphEngineFeatureVerdictOf(engine, feature) === "SUPPORTED";
}

/**
 * Reports whether an engine explicitly marks a feature as unsupported.
 *
 * @param engine - The engine descriptor (or capabilities-only object).
 * @param feature - The feature name to query.
 * @returns `true` only for an explicit `NOT_SUPPORTED` verdict.
 */
export function graphEngineFeatureIsBlocked(
  engine: Pick<GraphEngineDescriptor, "capabilities"> | undefined,
  feature: string
): boolean {
  return graphEngineFeatureVerdictOf(engine, feature) === "NOT_SUPPORTED";
}
