/**
 * @module as-graph/tests/unit/graph/GraphDriverRouter.test
 * @summary SAA-4587 evidence: admission routing selects a registered backend,
 * fails closed on unregistered/unknown/ineligible drivers and unsupported node
 * kinds, and only substitutes the deployment default under an explicit
 * `fallback: "default"`.
 */
import { describe, it, expect } from "@jest/globals";
import type { GraphWorkflowDocument } from "../../../src/shared/graph";
import type { GraphExecutionBackend } from "../../../src/engine/execution/GraphExecutionBackend";
import {
  GraphDriverRouter,
  type GraphExecutionSelection,
} from "../../../src/engine/execution";
import {
  DEFAULT_GRAPH_NATIVE_FEATURES,
  type GraphConfiguredDriverId,
} from "../../../src/shared/graph";

function backend(
  name: string,
  options: { local?: boolean; unsupported?: string[] } = {}
): GraphExecutionBackend {
  return {
    local: options.local ?? true,
    codeMode: "hostSide",
    initialize: async () => undefined,
    execute: async () => {
      throw new Error(`stub '${name}' does not execute`);
    },
    ...(options.unsupported
      ? { unsupportedNodeKinds: () => options.unsupported as string[] }
      : {}),
  } as unknown as GraphExecutionBackend;
}

function selection(
  requestedEngineId: GraphConfiguredDriverId,
  overrides: Partial<GraphExecutionSelection> = {}
): GraphExecutionSelection {
  return {
    requestedEngineId,
    source: "decorator",
    fallback: "strict",
    profile: "native-balanced",
    nativeFeatures: DEFAULT_GRAPH_NATIVE_FEATURES,
    ignoredKeys: [],
    fallbackUsed: false,
    ...overrides,
  };
}

function workflow(kinds: string[] = ["math.add"]): GraphWorkflowDocument {
  return {
    id: "router-wf",
    name: "router-wf",
    inputs: [],
    outputs: [],
    nodes: kinds.map((kind, index) => ({
      id: `n${index}`,
      kind,
      parameters: {},
    })),
    edges: [],
  };
}

function router(options: {
  backends: Record<string, GraphExecutionBackend>;
  known?: string[];
  defaultEngineId?: string;
}) {
  const backends = new Map(Object.entries(options.backends));
  const defaultEngineId = options.defaultEngineId ?? "local";
  return new GraphDriverRouter({
    backends,
    defaultBackend: backends.get(defaultEngineId) as GraphExecutionBackend,
    defaultEngineId,
    knownDriverIds: new Set(Object.keys(options.backends).concat(options.known ?? [])),
  });
}

describe("GraphDriverRouter (SAA-4582)", () => {
  const local = backend("local");
  const mastra = backend("mastra", { local: false });
  const dagster = backend("dagster", { local: false });

  it("routes to the registered backend a workflow requests", () => {
    const routing = router({
      backends: { local, mastra },
    }).route(workflow(), selection("mastra"));
    expect(routing.backend).toBe(mastra);
    expect(routing.requestedEngineId).toBe("mastra");
    expect(routing.effectiveEngineId).toBe("mastra");
    expect(routing.fallbackUsed).toBe(false);
  });

  it("uses the deployment default when no selection is supplied", () => {
    const routing = router({ backends: { local, mastra } }).route(workflow());
    expect(routing.backend).toBe(local);
    expect(routing.effectiveEngineId).toBe("local");
  });

  it("fails GRAPH_DRIVER_UNAVAILABLE for a known but unregistered driver", () => {
    expect(() =>
      router({ backends: { local }, known: ["dagster"] }).route(
        workflow(),
        selection("dagster")
      )
    ).toThrow(
      expect.objectContaining({ graphCode: "GRAPH_DRIVER_UNAVAILABLE" })
    );
  });

  it("fails GRAPH_DRIVER_UNKNOWN for an unknown driver", () => {
    expect(() =>
      router({ backends: { local } }).route(workflow(), selection("bogus"))
    ).toThrow(expect.objectContaining({ graphCode: "GRAPH_DRIVER_UNKNOWN" }));
  });

  it("fails GRAPH_LOCAL_UNSUPPORTED_NODE_KIND for a mastra-only kind on local", () => {
    expect(() =>
      router({ backends: { local, mastra } }).route(
        workflow(["core.agent"]),
        selection("local")
      )
    ).toThrow(
      expect.objectContaining({ graphCode: "GRAPH_LOCAL_UNSUPPORTED_NODE_KIND" })
    );
  });

  it("fails GRAPH_DRIVER_INELIGIBLE for a mastra-only kind on another non-local driver", () => {
    expect(() =>
      router({ backends: { local, dagster } }).route(
        workflow(["core.io.browser"]),
        selection("dagster")
      )
    ).toThrow(
      expect.objectContaining({ graphCode: "GRAPH_DRIVER_INELIGIBLE" })
    );
  });

  it("admits a mastra-only kind on the mastra driver", () => {
    const routing = router({ backends: { local, mastra } }).route(
      workflow(["core.agent"]),
      selection("mastra")
    );
    expect(routing.backend).toBe(mastra);
  });

  it("fails GRAPH_DRIVER_FEATURE_UNSUPPORTED for a kind the selected backend declares unsupported", () => {
    const limited = backend("dagster", {
      local: false,
      unsupported: ["math.add"],
    });
    expect(() =>
      router({ backends: { local, dagster: limited } }).route(
        workflow(["math.add"]),
        selection("dagster")
      )
    ).toThrow(
      expect.objectContaining({ graphCode: "GRAPH_DRIVER_FEATURE_UNSUPPORTED" })
    );
  });

  it("substitutes the deployment default only under fallback default", () => {
    const routing = router({ backends: { local }, known: ["mastra"] }).route(
      workflow(),
      selection("mastra", { fallback: "default" })
    );
    expect(routing.backend).toBe(local);
    expect(routing.requestedEngineId).toBe("mastra");
    expect(routing.effectiveEngineId).toBe("local");
    expect(routing.fallbackUsed).toBe(true);
  });

  it("fails closed instead of falling back under strict", () => {
    expect(() =>
      router({ backends: { local }, known: ["mastra"] }).route(
        workflow(),
        selection("mastra", { fallback: "strict" })
      )
    ).toThrow(
      expect.objectContaining({ graphCode: "GRAPH_DRIVER_UNAVAILABLE" })
    );
  });
});
