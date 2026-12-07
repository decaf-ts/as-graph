/**
 * @module as-graph/tests/unit/nest/GraphEngineCapabilityGateContract.test
 * @summary SAA-2596 P1-07 verification: the frontend-safe UI gate contract the
 * editor uses to enable/disable per-engine feature controls.
 * @description Exercises the shared gate helpers
 * (`graphEngineFeatureIsBlocked`, `graphEngineSupportsFeature`,
 * `graphEngineFeatureVerdictOf`) against the served manifest and a synthetic
 * policy table. The editor-facing policy is fail-closed on an explicit
 * `NOT_SUPPORTED` verdict: only `NOT_SUPPORTED` blocks a control, while
 * `SUPPORTED`, `EXTENSION_POINT` and an undeclared feature all stay enabled (the
 * editor offers them and the backend fails closed at call time when a feature is
 * absent).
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
  GRAPH_ENGINE_FEATURE,
  graphEngineFeatureIsBlocked,
  graphEngineFeatureVerdictOf,
  graphEngineSupportsFeature,
  type GraphEngineCapabilityManifest,
  type GraphEngineDescriptor,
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

/** A synthetic engine covering all three verdicts plus an undeclared feature. */
const POLICY_ENGINE: GraphEngineDescriptor = {
  engineId: "policy",
  displayName: "Policy",
  local: false,
  pinnedEngineVersion: "test",
  capabilities: [
    { feature: "supportedFeature", verdict: "SUPPORTED" },
    { feature: "blockedFeature", verdict: "NOT_SUPPORTED" },
    { feature: "extensionFeature", verdict: "EXTENSION_POINT" },
  ],
};

describe("GraphEngineCapabilityGateContract (SAA-2596 P1-07)", () => {
  beforeEach(() => {
    GraphExecutionBackendRegistry.clear();
  });

  afterAll(() => {
    GraphExecutionBackendRegistry.clear();
  });

  describe("explicit NOT_SUPPORTED blocks", () => {
    it("blocks the Dagster pinning/testStep/credentialProviders controls", () => {
      const manifest = buildServedManifest();
      const dagster = engineOf(manifest, DAGSTER_BACKEND_FLAVOUR);

      expect(
        graphEngineFeatureIsBlocked(dagster, GRAPH_ENGINE_FEATURE.pinning)
      ).toBe(true);
      expect(
        graphEngineFeatureIsBlocked(dagster, GRAPH_ENGINE_FEATURE.testStep)
      ).toBe(true);
      expect(
        graphEngineFeatureIsBlocked(
          dagster,
          GRAPH_ENGINE_FEATURE.credentialProviders
        )
      ).toBe(true);
      // A supported/extension-point feature is never blocked.
      expect(
        graphEngineFeatureIsBlocked(dagster, GRAPH_ENGINE_FEATURE.workflowRun)
      ).toBe(false);
    });

    it("blocks only the explicit NOT_SUPPORTED synthetic row", () => {
      expect(
        graphEngineFeatureIsBlocked(POLICY_ENGINE, "blockedFeature")
      ).toBe(true);
      expect(
        graphEngineFeatureIsBlocked(POLICY_ENGINE, "supportedFeature")
      ).toBe(false);
      expect(
        graphEngineFeatureIsBlocked(POLICY_ENGINE, "extensionFeature")
      ).toBe(false);
      expect(
        graphEngineFeatureIsBlocked(POLICY_ENGINE, "undeclaredFeature")
      ).toBe(false);
    });
  });

  describe("SUPPORTED / EXTENSION_POINT / undeclared allow", () => {
    it("does not block Mastra or local pinning/testStep", () => {
      const manifest = buildServedManifest();
      const mastra = engineOf(manifest, MASTRA_BACKEND_FLAVOUR);
      const local = engineOf(manifest, GRAPH_LOCAL_EXECUTION_BACKEND);

      for (const engine of [mastra, local]) {
        expect(
          graphEngineFeatureIsBlocked(engine, GRAPH_ENGINE_FEATURE.pinning)
        ).toBe(false);
        expect(
          graphEngineFeatureIsBlocked(engine, GRAPH_ENGINE_FEATURE.testStep)
        ).toBe(false);
      }
      // EXTENSION_POINT allows: local exposes credential providers through one.
      expect(
        graphEngineFeatureIsBlocked(
          local,
          GRAPH_ENGINE_FEATURE.credentialProviders
        )
      ).toBe(false);
    });

    it("allows SUPPORTED, EXTENSION_POINT and undeclared synthetic features", () => {
      for (const feature of [
        "supportedFeature",
        "extensionFeature",
        "undeclaredFeature",
      ]) {
        expect(graphEngineFeatureIsBlocked(POLICY_ENGINE, feature)).toBe(false);
      }

      // Undeclared is not the same as supported: it simply does not block.
      expect(
        graphEngineFeatureVerdictOf(POLICY_ENGINE, "undeclaredFeature")
      ).toBeUndefined();
    });

    it("treats an absent engine as non-blocking and non-supporting", () => {
      expect(
        graphEngineFeatureIsBlocked(undefined, GRAPH_ENGINE_FEATURE.pinning)
      ).toBe(false);
      expect(
        graphEngineSupportsFeature(undefined, GRAPH_ENGINE_FEATURE.pinning)
      ).toBe(false);
    });
  });

  describe("graphEngineSupportsFeature", () => {
    it("supports Mastra and local pinning but not Dagster pinning", () => {
      const manifest = buildServedManifest();
      const mastra = engineOf(manifest, MASTRA_BACKEND_FLAVOUR);
      const local = engineOf(manifest, GRAPH_LOCAL_EXECUTION_BACKEND);
      const dagster = engineOf(manifest, DAGSTER_BACKEND_FLAVOUR);

      expect(
        graphEngineSupportsFeature(mastra, GRAPH_ENGINE_FEATURE.pinning)
      ).toBe(true);
      expect(
        graphEngineSupportsFeature(local, GRAPH_ENGINE_FEATURE.pinning)
      ).toBe(true);
      expect(
        graphEngineSupportsFeature(dagster, GRAPH_ENGINE_FEATURE.pinning)
      ).toBe(false);
    });

    it("only reports SUPPORTED as supported, never EXTENSION_POINT or undeclared", () => {
      expect(
        graphEngineSupportsFeature(POLICY_ENGINE, "supportedFeature")
      ).toBe(true);
      expect(
        graphEngineSupportsFeature(POLICY_ENGINE, "extensionFeature")
      ).toBe(false);
      expect(
        graphEngineSupportsFeature(POLICY_ENGINE, "undeclaredFeature")
      ).toBe(false);

      const manifest = buildServedManifest();
      const local = engineOf(manifest, GRAPH_LOCAL_EXECUTION_BACKEND);
      expect(
        graphEngineSupportsFeature(
          local,
          GRAPH_ENGINE_FEATURE.credentialProviders
        )
      ).toBe(false);
    });
  });
});
