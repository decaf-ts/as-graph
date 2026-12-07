/**
 * @module as-graph/tests/unit/nest/GraphEngineCapabilitySnapshot.test
 * @summary SAA-2596 P1-07 verification: the served engine capability manifest
 * snapshot for the local, Dagster and Mastra backends.
 * @description Locks the normalized P1-07 capability rows the backend gates and
 * the editor's feature toggles read from `buildGraphEngineCapabilityManifest`.
 * The manifest is built through the same spy-backend pattern as the C20 manifest
 * test, so no backend method is probed while snapshotting.
 *
 * The snapshot covers:
 * - Mastra: the new P1-07 rows (`runEventStream`, `testStep`,
 *   `credentialProviders`, `workflowRun`) alongside the already-supported
 *   `pinning`/`stepPerNode`;
 * - Dagster: the honest `NOT_SUPPORTED` rows, with `workflowRun` the only
 *   supported P1-07 feature and no false `SUPPORTED` row;
 * - Local: the nine static P1-07 rows derived after the three backend-derived
 *   rows, with `workflowResume` the only gap and `credentialProviders` an
 *   extension point.
 */
import {
  jest,
  describe,
  beforeEach,
  afterAll,
  it,
  expect,
} from "@jest/globals";

import type { GraphExecutionBackend } from "../../../src/engine/execution/GraphExecutionBackend";
import { GraphExecutionBackendRegistry } from "../../../src/engine/execution/GraphExecutionBackendRegistry";
import { GRAPH_LOCAL_EXECUTION_BACKEND } from "../../../src/engine/constants";
import { DAGSTER_BACKEND_FLAVOUR } from "../../../src/dagster/constants";
import { MASTRA_BACKEND_FLAVOUR } from "../../../src/mastra/types";
import { buildGraphEngineCapabilityManifest } from "../../../src/nest/graph/GraphEngineCapabilityManifest";
import {
  GRAPH_ENGINE_CAPABILITY_CONTRACT,
  GRAPH_ENGINE_FEATURE,
  graphEngineFeatureVerdictOf,
  type GraphEngineCapabilityManifest,
  type GraphEngineDescriptor,
  type GraphEngineFeatureName,
} from "../../../src/shared/graph/GraphEngineCapabilityContract";

/** A backend whose every method throws if the manifest builder calls it. */
function spyBackend(
  overrides: Partial<GraphExecutionBackend> = {}
): GraphExecutionBackend {
  const boom = (name: string) =>
    jest.fn(() => {
      throw new Error(
        `backend.${name}() must not be invoked while building the manifest`
      );
    });
  return {
    initialize: boom("initialize") as unknown as GraphExecutionBackend["initialize"],
    local: true,
    codeMode: "hostSide",
    capabilities: {
      codeMode: "hostSide",
      workflows: { list: "supported", get: "supported" },
    },
    listWorkflows: boom("listWorkflows") as unknown as GraphExecutionBackend["listWorkflows"],
    getWorkflow: boom("getWorkflow") as unknown as GraphExecutionBackend["getWorkflow"],
    execute: boom("execute") as unknown as GraphExecutionBackend["execute"],
    ...overrides,
  };
}

/** Builds the manifest exactly as the server serves it at boot. */
function buildServedManifest(): GraphEngineCapabilityManifest {
  GraphExecutionBackendRegistry.register(
    GRAPH_LOCAL_EXECUTION_BACKEND,
    spyBackend()
  );
  GraphExecutionBackendRegistry.register(
    DAGSTER_BACKEND_FLAVOUR,
    spyBackend({ local: false })
  );
  GraphExecutionBackendRegistry.register(
    MASTRA_BACKEND_FLAVOUR,
    spyBackend({ local: false })
  );
  return buildGraphEngineCapabilityManifest(
    GraphExecutionBackendRegistry.list()
  );
}

function engineOf(
  manifest: GraphEngineCapabilityManifest,
  engineId: string
): GraphEngineDescriptor {
  const engine = manifest.engines.find((entry) => entry.engineId === engineId);
  expect(engine).toBeDefined();
  return engine as GraphEngineDescriptor;
}

/** The canonical P1-07 feature surface this snapshot locks. */
const P1_07_FEATURES: GraphEngineFeatureName[] = [
  GRAPH_ENGINE_FEATURE.workflowCreate,
  GRAPH_ENGINE_FEATURE.workflowUpdate,
  GRAPH_ENGINE_FEATURE.workflowDelete,
  GRAPH_ENGINE_FEATURE.workflowRun,
  GRAPH_ENGINE_FEATURE.workflowResume,
  GRAPH_ENGINE_FEATURE.pinning,
  GRAPH_ENGINE_FEATURE.stepPerNode,
  GRAPH_ENGINE_FEATURE.testStep,
  GRAPH_ENGINE_FEATURE.credentialProviders,
  GRAPH_ENGINE_FEATURE.runEventStream,
];

describe("GraphEngineCapabilityManifest snapshot (SAA-2596 P1-07)", () => {
  beforeEach(() => {
    GraphExecutionBackendRegistry.clear();
  });

  afterAll(() => {
    GraphExecutionBackendRegistry.clear();
  });

  it("serves the Mastra P1-07 rows with their supported/extension verdicts", () => {
    const manifest = buildServedManifest();
    const mastra = engineOf(manifest, MASTRA_BACKEND_FLAVOUR);

    expect(graphEngineFeatureVerdictOf(mastra, GRAPH_ENGINE_FEATURE.pinning)).toBe(
      "SUPPORTED"
    );
    expect(
      graphEngineFeatureVerdictOf(mastra, GRAPH_ENGINE_FEATURE.stepPerNode)
    ).toBe("SUPPORTED");
    expect(
      graphEngineFeatureVerdictOf(mastra, GRAPH_ENGINE_FEATURE.testStep)
    ).toBe("SUPPORTED");
    expect(
      graphEngineFeatureVerdictOf(
        mastra,
        GRAPH_ENGINE_FEATURE.credentialProviders
      )
    ).toBe("EXTENSION_POINT");
    expect(
      graphEngineFeatureVerdictOf(mastra, GRAPH_ENGINE_FEATURE.runEventStream)
    ).toBe("SUPPORTED");
    expect(
      graphEngineFeatureVerdictOf(mastra, GRAPH_ENGINE_FEATURE.workflowRun)
    ).toBe("SUPPORTED");
  });

  it("serves the Dagster P1-07 rows as honest NOT_SUPPORTED with only workflowRun supported", () => {
    const manifest = buildServedManifest();
    const dagster = engineOf(manifest, DAGSTER_BACKEND_FLAVOUR);

    for (const feature of [
      GRAPH_ENGINE_FEATURE.pinning,
      GRAPH_ENGINE_FEATURE.stepPerNode,
      GRAPH_ENGINE_FEATURE.testStep,
      GRAPH_ENGINE_FEATURE.credentialProviders,
      GRAPH_ENGINE_FEATURE.workflowCreate,
      GRAPH_ENGINE_FEATURE.workflowUpdate,
      GRAPH_ENGINE_FEATURE.workflowDelete,
      GRAPH_ENGINE_FEATURE.workflowResume,
    ]) {
      expect(graphEngineFeatureVerdictOf(dagster, feature)).toBe(
        "NOT_SUPPORTED"
      );
    }
    expect(
      graphEngineFeatureVerdictOf(dagster, GRAPH_ENGINE_FEATURE.workflowRun)
    ).toBe("SUPPORTED");

    // No P1-07 feature is falsely advertised as supported on Dagster: the only
    // SUPPORTED P1-07 row is `workflowRun`, and undeclared rows are not
    // SUPPORTED either.
    for (const feature of P1_07_FEATURES) {
      const supported =
        graphEngineFeatureVerdictOf(dagster, feature) === "SUPPORTED";
      expect(supported).toBe(feature === GRAPH_ENGINE_FEATURE.workflowRun);
    }
  });

  it("serves the local P1-07 rows after the three backend-derived rows", () => {
    const manifest = buildServedManifest();
    const local = engineOf(manifest, GRAPH_LOCAL_EXECUTION_BACKEND);

    for (const feature of [
      GRAPH_ENGINE_FEATURE.pinning,
      GRAPH_ENGINE_FEATURE.testStep,
      GRAPH_ENGINE_FEATURE.workflowRun,
      GRAPH_ENGINE_FEATURE.workflowCreate,
      GRAPH_ENGINE_FEATURE.workflowUpdate,
      GRAPH_ENGINE_FEATURE.workflowDelete,
      GRAPH_ENGINE_FEATURE.runEventStream,
    ]) {
      expect(graphEngineFeatureVerdictOf(local, feature)).toBe("SUPPORTED");
    }
    expect(
      graphEngineFeatureVerdictOf(local, GRAPH_ENGINE_FEATURE.workflowResume)
    ).toBe("NOT_SUPPORTED");
    expect(
      graphEngineFeatureVerdictOf(
        local,
        GRAPH_ENGINE_FEATURE.credentialProviders
      )
    ).toBe("EXTENSION_POINT");

    // The static rows are appended, not interleaved: the first three local rows
    // stay the backend-derived projection.
    expect(local.capabilities.slice(0, 3).map((row) => row.feature)).toEqual([
      "codeMode",
      "workflowList",
      "workflowLookup",
    ]);
  });

  it("serves only canonical P1-07 feature names and declared verdicts", () => {
    const manifest = buildServedManifest();
    const canonicalFeatures = new Set<string>(
      Object.values(GRAPH_ENGINE_FEATURE)
    );

    // Every feature this snapshot asserts on is a declared contract key, so a
    // renamed or misspelled row cannot silently slip through.
    for (const feature of P1_07_FEATURES) {
      expect(canonicalFeatures.has(feature)).toBe(true);
    }

    // The local engine serves the canonical vocabulary only.
    const local = engineOf(manifest, GRAPH_LOCAL_EXECUTION_BACKEND);
    for (const row of local.capabilities) {
      expect(canonicalFeatures.has(row.feature)).toBe(true);
    }

    // Every served verdict, including the engine-specific Mastra/Dagster rows
    // outside the canonical feature vocabulary, uses a declared verdict.
    for (const engine of manifest.engines) {
      for (const row of engine.capabilities) {
        expect(
          GRAPH_ENGINE_CAPABILITY_CONTRACT.verdicts as readonly string[]
        ).toContain(row.verdict);
      }
    }
  });
});
