/**
 * @module as-graph/tests/unit/graph/GraphNativePlanCache
 * @summary SAA-4625 regression for DCFG-16: `native.plan.cache` defaults to
 * `true` in both native profiles, and enabling/disabling the per-plan
 * edge/port/manifest caches produces identical workflow outputs and node
 * results.
 */
import { describe, it, expect } from "@jest/globals";
import type { GraphWorkflowDocument } from "../../../src/shared/graph";
import {
  DEFAULT_GRAPH_NATIVE_FEATURES,
  NATIVE_THROUGHPUT_FEATURES,
  graphNativeProfilePreset,
  mergeGraphNativeFeatures,
} from "../../../src/shared/graph";
import { resolveGraphExecution } from "../../../src/engine/execution/GraphExecutionResolver";
import { GraphNodeExecutorRegistry } from "../../../src/engine/registry/GraphNodeExecutorRegistry";
import { defineGraphNode } from "../../../src/engine/catalog/GraphNodeRegistration";
import type { GraphNodeExecutor } from "../../../src/engine/execution/GraphNodeExecutor";
import type { GraphExecutionResult } from "../../../src/engine/types";
import {
  bootEngine,
  documentEdge,
  documentNode,
  documentPort,
  freshCatalogue,
} from "./engine-fixtures";

type KindSpec = {
  kind: string;
  inputs: string[];
  outputs: string[];
  execute: GraphNodeExecutor["execute"];
};

const KINDS: KindSpec[] = [
  {
    kind: "test.split",
    inputs: ["value"],
    outputs: ["left", "right"],
    execute: (request) => {
      const value = Number(request.inputs.value);
      return { left: value, right: value + 1 };
    },
  },
  {
    kind: "test.double",
    inputs: ["value"],
    outputs: ["result"],
    execute: (request) => ({ result: Number(request.inputs.value) * 2 }),
  },
  {
    kind: "test.increment",
    inputs: ["value"],
    outputs: ["result"],
    execute: (request) => ({ result: Number(request.inputs.value) + 10 }),
  },
  {
    kind: "test.sum",
    inputs: ["left", "right"],
    outputs: ["result"],
    execute: (request) => ({
      result:
        Number(request.inputs.left) + Number(request.inputs.right),
    }),
  },
];

async function buildEngine(): Promise<
  Awaited<ReturnType<typeof bootEngine>>
> {
  const catalogue = freshCatalogue();
  for (const spec of KINDS) {
    catalogue.register(
      defineGraphNode({
        manifest: {
          kind: spec.kind,
          display: { name: spec.kind },
          inputs: spec.inputs.map((id) => ({
            id,
            label: id,
            direction: "input" as const,
          })),
          outputs: spec.outputs.map((id) => ({
            id,
            label: id,
            direction: "output" as const,
          })),
          parameters: [],
        },
        executor: { execute: spec.execute },
      })
    );
  }
  return bootEngine({
    registry: new GraphNodeExecutorRegistry(catalogue),
  });
}

function branchingDocument(
  id: string,
  planCache?: boolean
): GraphWorkflowDocument {
  const document: GraphWorkflowDocument = {
    id,
    name: id,
    inputs: [documentPort("value")],
    outputs: [documentPort("result")],
    nodes: [
      documentNode("split", "test.split"),
      documentNode("left", "test.double"),
      documentNode("right", "test.increment"),
      documentNode("join", "test.sum"),
    ],
    edges: [
      documentEdge("e0", ["workflow", "value"], ["node", "split", "value"]),
      documentEdge("e1", ["node", "split", "left"], ["node", "left", "value"]),
      documentEdge(
        "e2",
        ["node", "split", "right"],
        ["node", "right", "value"]
      ),
      documentEdge("e3", ["node", "left", "result"], ["node", "join", "left"]),
      documentEdge(
        "e4",
        ["node", "right", "result"],
        ["node", "join", "right"]
      ),
      documentEdge("e5", ["node", "join", "result"], ["workflow", "result"]),
    ],
  };
  if (planCache !== undefined) {
    document.settings = {
      execution: {
        driver: "local",
        native: { plan: { cache: planCache } },
      } as never,
    };
  }
  return document;
}

function projectNodeBehaviour(
  result: GraphExecutionResult
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(result.nodeResults).map(([nodeId, node]) => [
      nodeId,
      {
        status: node.status,
        inputs: node.inputs,
        outputs: node.outputs,
        ...(node.fromCache !== undefined
          ? { fromCache: node.fromCache }
          : {}),
        ...(node.error
          ? { error: { code: node.error.code, message: node.error.message } }
          : {}),
      },
    ])
  );
}

describe("native plan cache (DCFG-16, SAA-4625)", () => {
  it("defaults plan.cache to true for both profile presets", () => {
    expect(DEFAULT_GRAPH_NATIVE_FEATURES.plan.cache).toBe(true);
    expect(NATIVE_THROUGHPUT_FEATURES.plan.cache).toBe(true);
    expect(graphNativeProfilePreset("native-balanced").plan.cache).toBe(true);
    expect(graphNativeProfilePreset("native-throughput").plan.cache).toBe(true);
    expect(mergeGraphNativeFeatures("native-balanced", undefined).plan.cache).toBe(
      true
    );
    expect(mergeGraphNativeFeatures("native-throughput", undefined).plan.cache).toBe(
      true
    );
  });

  it("resolves plan.cache as true by default and false when overridden", async () => {
    const enabled = await resolveGraphExecution({
      document: branchingDocument("dcfg16-resolve-enabled"),
      deploymentDefault: "local",
    });
    expect(enabled.nativeFeatures.plan.cache).toBe(true);

    const disabled = await resolveGraphExecution({
      document: branchingDocument("dcfg16-resolve-disabled", false),
      deploymentDefault: "local",
    });
    expect(disabled.nativeFeatures.plan.cache).toBe(false);
  });

  it("produces identical workflow outputs and node behaviour with plan.cache default/true/false", async () => {
    const engine = await buildEngine();

    const enabledDefault = await engine.execute(
      branchingDocument("dcfg16-default"),
      { value: 4 }
    );
    const enabledExplicit = await engine.execute(
      branchingDocument("dcfg16-explicit-true", true),
      { value: 4 }
    );
    const disabled = await engine.execute(
      branchingDocument("dcfg16-disabled", false),
      { value: 4 }
    );

    for (const result of [enabledDefault, enabledExplicit, disabled]) {
      expect(result.status).toBe("succeeded");
      expect(result.outputs).toEqual({ result: 23 });
      expect(result.nodeResults.split.outputs).toEqual({ left: 4, right: 5 });
      expect(result.nodeResults.left.outputs).toEqual({ result: 8 });
      expect(result.nodeResults.right.outputs).toEqual({ result: 15 });
      expect(result.nodeResults.join.outputs).toEqual({ result: 23 });
    }

    expect(projectNodeBehaviour(disabled)).toEqual(
      projectNodeBehaviour(enabledDefault)
    );
    expect(projectNodeBehaviour(enabledExplicit)).toEqual(
      projectNodeBehaviour(enabledDefault)
    );
  });
});
