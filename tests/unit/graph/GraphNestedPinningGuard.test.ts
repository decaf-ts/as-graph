/**
 * @module as-graph/tests/unit/graph/GraphNestedPinningGuard.test
 * @summary SAA-4693 regression evidence for SAA-4626: loop and errorBoundary
 * nested bodies fail closed before execution when pinning is disabled, across
 * manifest-only and document-declared pinnable nodes, including nested bodies
 * more than one level deep.
 */
import { describe, it, expect } from "@jest/globals";
import type {
  GraphExecutionOptions,
  GraphNodeExecutionRequest,
} from "../../../src/engine/types";
import type {
  GraphNativeDriverFeatures,
  GraphNodeInstance,
  GraphWorkflowDocument,
} from "../../../src/shared/graph";
import { mergeGraphNativeFeatures } from "../../../src/shared/graph";
import { GraphNodeExecutorRegistry } from "../../../src/engine/registry/GraphNodeExecutorRegistry";
import { registerBuiltInGraphNodes } from "../../../src/engine/catalog/GraphBuiltInRegistrations";
import { defineGraphNode } from "../../../src/engine/catalog/GraphNodeRegistration";
import type { GraphNodeExecutor } from "../../../src/engine/execution/GraphNodeExecutor";
import {
  bootEngine,
  documentEdge,
  documentNode,
  documentPort,
  freshCatalogue,
} from "./engine-fixtures";

const PINNABLE = {
  enabled: true,
  strategy: "manual",
  includeDependencies: false,
} as const;

type PinnableMode = "manifest" | "document" | "none";
type BoundaryBranch = "try" | "catch" | "finally";

interface ToggleCase {
  label: string;
  unsupported: string[];
  options: Partial<GraphExecutionOptions>;
  execution?: Record<string, unknown>;
}

function nativeFeatures(
  overrides: Parameters<typeof mergeGraphNativeFeatures>[1]
): GraphNativeDriverFeatures {
  return mergeGraphNativeFeatures(undefined, overrides);
}

const TOGGLES: ToggleCase[] = [
  {
    label: "top-level pinning: false",
    unsupported: ["pinning"],
    options: { pinning: false },
  },
  {
    label: "nativeFeatures.pinning.reads: false",
    unsupported: ["pinning.reads"],
    options: { nativeFeatures: nativeFeatures({ pinning: { reads: false } }) },
  },
  {
    label: "nativeFeatures.pinning.fingerprints: false",
    unsupported: ["pinning.fingerprints"],
    options: {
      nativeFeatures: nativeFeatures({ pinning: { fingerprints: false } }),
    },
  },
  {
    label: 'nativeFeatures.pinning.writes: "off"',
    unsupported: ["pinning.writes"],
    options: {
      nativeFeatures: nativeFeatures({ pinning: { writes: "off" } }),
    },
  },
  {
    label: "settings.execution.pinning: false",
    unsupported: ["pinning"],
    options: {},
    execution: { pinning: false },
  },
];

const PINNABLE_MODES: PinnableMode[] = ["manifest", "document"];
const BOUNDARY_BRANCHES: BoundaryBranch[] = ["try", "catch", "finally"];

interface Harness {
  engine: Awaited<ReturnType<typeof bootEngine>>;
  counts: Record<string, number>;
  resetCounts: () => void;
}

async function buildHarness(
  options: { defaultOptions?: Partial<GraphExecutionOptions> } = {}
): Promise<Harness> {
  const catalogue = freshCatalogue();
  const counts: Record<string, number> = {};
  const echoExecutor: GraphNodeExecutor = {
    execute: (request: GraphNodeExecutionRequest) => {
      const nodeId = request.nodeId;
      counts[nodeId] = (counts[nodeId] ?? 0) + 1;
      return { result: request.inputs.value };
    },
  };
  const register = async (
    kind: string,
    manifestMetadata?: Record<string, unknown>,
    executor: GraphNodeExecutor = echoExecutor
  ) =>
    catalogue.register(
      defineGraphNode({
        manifest: {
          kind,
          display: { name: kind },
          inputs: [{ id: "value", label: "value", direction: "input" }],
          outputs: [{ id: "result", label: "result", direction: "output" }],
          parameters: [],
          ...(manifestMetadata ? { metadata: manifestMetadata as never } : {}),
        },
        executor,
      })
    );
  const failExecutor: GraphNodeExecutor = {
    execute: (request: GraphNodeExecutionRequest) => {
      counts[request.nodeId] = (counts[request.nodeId] ?? 0) + 1;
      throw new Error("boom");
    },
  };
  await register("test.echo");
  await register("test.pinnable.manifest", { pinnable: PINNABLE });
  await register("test.fail", undefined, failExecutor);
  const engine = await bootEngine({
    registry: new GraphNodeExecutorRegistry(catalogue),
    ...(options.defaultOptions ? { defaultOptions: options.defaultOptions } : {}),
  });
  await registerBuiltInGraphNodes(catalogue);
  return {
    engine,
    counts,
    resetCounts: () => {
      for (const key of Object.keys(counts)) delete counts[key];
    },
  };
}

function bodyNode(mode: PinnableMode): GraphNodeInstance {
  const kind = mode === "manifest" ? "test.pinnable.manifest" : "test.echo";
  return documentNode(
    "bodyNode",
    kind,
    {},
    mode === "document" ? { metadata: { pinnable: PINNABLE } } : {}
  );
}

function bodyDocument(
  id: string,
  mode: PinnableMode,
  nodeId = "bodyNode",
  inputPort = "value"
): GraphWorkflowDocument {
  const node =
    nodeId === "bodyNode"
      ? bodyNode(mode)
      : documentNode(
          nodeId,
          mode === "manifest" ? "test.pinnable.manifest" : "test.echo",
          {},
          mode === "document" ? { metadata: { pinnable: PINNABLE } } : {}
        );
  return {
    id,
    name: id,
    inputs: [documentPort(inputPort)],
    outputs: [documentPort("result")],
    nodes: [node],
    edges: [
      documentEdge(`${id}-in`, ["workflow", inputPort], ["node", node.id, "value"]),
      documentEdge(
        `${id}-out`,
        ["node", node.id, "result"],
        ["workflow", "result"]
      ),
    ],
  };
}

function failingBodyDocument(id: string): GraphWorkflowDocument {
  return {
    id,
    name: id,
    inputs: [documentPort("value")],
    outputs: [documentPort("result")],
    nodes: [documentNode("failing", "test.fail")],
    edges: [
      documentEdge(`${id}-in`, ["workflow", "value"], ["node", "failing", "value"]),
      documentEdge(`${id}-out`, ["node", "failing", "result"], ["workflow", "result"]),
    ],
  };
}

function nestedLoopBody(id: string, innerBody: GraphWorkflowDocument): GraphWorkflowDocument {
  return {
    id,
    name: id,
    inputs: [documentPort("item")],
    outputs: [documentPort("result")],
    nodes: [
      documentNode("innerLoop", "core.loop.foreach", {}, {
        loop: { body: innerBody },
      }),
    ],
    edges: [
      documentEdge(`${id}-in`, ["workflow", "item"], ["node", "innerLoop", "items"]),
      documentEdge(
        `${id}-out`,
        ["node", "innerLoop", "results"],
        ["workflow", "result"]
      ),
    ],
  };
}

function loopDocument(
  id: string,
  body: GraphWorkflowDocument,
  options: {
    leadingEcho?: boolean;
    execution?: Record<string, unknown>;
  } = {}
): GraphWorkflowDocument {
  const nodes = options.leadingEcho
    ? [
        documentNode("before", "test.echo"),
        documentNode("loop", "core.loop.foreach", {}, { loop: { body } }),
      ]
    : [documentNode("loop", "core.loop.foreach", {}, { loop: { body } })];
  const edges = options.leadingEcho
    ? [
        documentEdge("e0", ["workflow", "items"], ["node", "before", "value"]),
        documentEdge("e1", ["node", "before", "result"], ["node", "loop", "items"]),
        documentEdge("e2", ["node", "loop", "results"], ["workflow", "result"]),
      ]
    : [
        documentEdge("e0", ["workflow", "items"], ["node", "loop", "items"]),
        documentEdge("e1", ["node", "loop", "results"], ["workflow", "result"]),
      ];
  return {
    id,
    name: id,
    inputs: [documentPort("items")],
    outputs: [documentPort("result")],
    nodes,
    edges,
    ...(options.execution
      ? { settings: { execution: options.execution as never } }
      : {}),
  };
}

function boundaryDocument(
  id: string,
  bodies: Partial<Record<BoundaryBranch, GraphWorkflowDocument>>,
  options: {
    leadingEcho?: boolean;
    execution?: Record<string, unknown>;
  } = {}
): GraphWorkflowDocument {
  const errorBoundary = {
    try: bodies.try,
    ...(bodies.catch ? { catch: bodies.catch } : {}),
    ...(bodies.finally ? { finally: bodies.finally } : {}),
  };
  const nodes = options.leadingEcho
    ? [
        documentNode("before", "test.echo"),
        documentNode(
          "boundary",
          "core.flow.errorBoundary",
          {},
          { errorBoundary: errorBoundary as never }
        ),
      ]
    : [
        documentNode(
          "boundary",
          "core.flow.errorBoundary",
          {},
          { errorBoundary: errorBoundary as never }
        ),
      ];
  const edges = options.leadingEcho
    ? [
        documentEdge("e0", ["workflow", "value"], ["node", "before", "value"]),
        documentEdge("e1", ["node", "before", "result"], ["node", "boundary", "value"]),
        documentEdge("e2", ["node", "boundary", "result"], ["workflow", "result"]),
      ]
    : [
        documentEdge("e0", ["workflow", "value"], ["node", "boundary", "value"]),
        documentEdge("e1", ["node", "boundary", "result"], ["workflow", "result"]),
      ];
  return {
    id,
    name: id,
    inputs: [documentPort("value")],
    outputs: [documentPort("result")],
    nodes,
    edges,
    ...(options.execution
      ? { settings: { execution: options.execution as never } }
      : {}),
  };
}

function boundaryBodiesFor(
  branch: BoundaryBranch,
  mode: PinnableMode
): Partial<Record<BoundaryBranch, GraphWorkflowDocument>> {
  const plainTry = bodyDocument(`plain-try-${branch}-${mode}`, "none", "plainTry");
  if (branch === "try") {
    return { try: bodyDocument(`pinnable-try-${mode}`, mode) };
  }
  if (branch === "catch") {
    return {
      try: plainTry,
      catch: bodyDocument(`pinnable-catch-${mode}`, mode),
    };
  }
  return {
    try: plainTry,
    finally: bodyDocument(`pinnable-finally-${mode}`, mode),
  };
}

async function expectFailClosed(
  harness: Harness,
  document: GraphWorkflowDocument,
  toggle: ToggleCase,
  inputs: Record<string, unknown>
): Promise<void> {
  await expect(
    harness.engine.execute(document, inputs, toggle.options as GraphExecutionOptions)
  ).rejects.toMatchObject({
    graphCode: "GRAPH_DRIVER_FEATURE_UNSUPPORTED",
    details: { unsupported: toggle.unsupported },
  });
  expect(harness.counts).toEqual({});
}

describe("nested pinning fail-closed guard (SAA-4693)", () => {
  it.each(TOGGLES)(
    "loop body with a document-declared pinnable node fails closed for $label",
    async (toggle) => {
      const harness = await buildHarness();
      const document = loopDocument(
        `loop-doc-${toggle.label}`,
        bodyDocument(`loop-body-${toggle.label}`, "document", "bodyNode", "item"),
        { execution: toggle.execution }
      );
      await expectFailClosed(harness, document, toggle, { items: [1] });
    }
  );

  it.each(TOGGLES)(
    "loop body with a manifest-only pinnable node fails closed for $label",
    async (toggle) => {
      const harness = await buildHarness();
      const document = loopDocument(
        `loop-manifest-doc-${toggle.label}`,
        bodyDocument(`loop-manifest-body-${toggle.label}`, "manifest", "bodyNode", "item"),
        { execution: toggle.execution }
      );
      await expectFailClosed(harness, document, toggle, { items: [1] });
    }
  );

  it("loop body with a manifest-only pinnable node fails closed with engine defaultOptions.pinning: false", async () => {
    const harness = await buildHarness({
      defaultOptions: { pinning: false },
    });
    const document = loopDocument(
      "loop-default-options-pinning-false",
      bodyDocument("loop-default-options-pinning-body", "manifest", "bodyNode", "item")
    );
    const toggle: ToggleCase = {
      label: "defaultOptions.pinning: false",
      unsupported: ["pinning"],
      options: {},
    };
    await expectFailClosed(harness, document, toggle, { items: [1] });
  });

  it.each(PINNABLE_MODES)(
    "errorBoundary try/catch/finally bodies with %s pinnable metadata fail closed for all pin toggles",
    async (mode) => {
      for (const branch of BOUNDARY_BRANCHES) {
        for (const toggle of TOGGLES) {
          const harness = await buildHarness();
          const document = boundaryDocument(
            `boundary-${mode}-${branch}-${toggle.label}`,
            boundaryBodiesFor(branch, mode),
            { execution: toggle.execution }
          );
          await expectFailClosed(harness, document, toggle, { value: "payload" });
        }
      }
    }
  );

  it("settings.execution.pinning: false rejects before a preceding non-pinnable node runs when a nested loop body has a manifest-only pinnable node", async () => {
    const harness = await buildHarness();
    const document = loopDocument(
      "nested-loop-pre-execution",
      bodyDocument("nested-loop-pre-execution-body", "manifest", "bodyNode", "item"),
      { leadingEcho: true, execution: { pinning: false } }
    );
    await expectFailClosed(
      harness,
      document,
      {
        label: "settings.execution.pinning: false",
        unsupported: ["pinning"],
        options: {},
        execution: { pinning: false },
      },
      { items: [1] }
    );
    expect(harness.counts.before).toBeUndefined();
    expect(harness.counts.bodyNode).toBeUndefined();
  });

  it.each(BOUNDARY_BRANCHES)(
    "settings.execution.pinning: false rejects before a preceding non-pinnable node runs when an errorBoundary %s body has a manifest-only pinnable node",
    async (branch) => {
      const harness = await buildHarness();
      const document = boundaryDocument(
        `nested-boundary-pre-execution-${branch}`,
        boundaryBodiesFor(branch, "manifest"),
        { leadingEcho: true, execution: { pinning: false } }
      );
      await expectFailClosed(
        harness,
        document,
        {
          label: "settings.execution.pinning: false",
          unsupported: ["pinning"],
          options: {},
          execution: { pinning: false },
        },
        { value: "payload" }
      );
      expect(harness.counts.before).toBeUndefined();
      expect(harness.counts.bodyNode).toBeUndefined();
    }
  );

  it("settings.execution.pinning: false rejects before a preceding non-pinnable node runs when a doubly nested loop body has a manifest-only pinnable node", async () => {
    const harness = await buildHarness();
    const innerBody = bodyDocument("nested-depth-inner-body", "manifest", "bodyNode", "item");
    const outerBody = nestedLoopBody("nested-depth-outer-body", innerBody);
    const document = loopDocument("nested-depth-pre-execution", outerBody, {
      leadingEcho: true,
      execution: { pinning: false },
    });
    await expectFailClosed(
      harness,
      document,
      {
        label: "settings.execution.pinning: false",
        unsupported: ["pinning"],
        options: {},
        execution: { pinning: false },
      },
      { items: [[1]] }
    );
    expect(harness.counts.before).toBeUndefined();
    expect(harness.counts.bodyNode).toBeUndefined();
  });

  it("runs a plain loop body under top-level pinning: false", async () => {
    const harness = await buildHarness();
    const document = loopDocument(
      "loop-positive-plain",
      bodyDocument("loop-positive-plain-body", "none", "bodyNode", "item")
    );
    const result = await harness.engine.execute(
      document,
      { items: [1, 2] },
      { pinning: false }
    );
    expect(result.status).toBe("succeeded");
    expect(result.outputs.result).toEqual([1, 2]);
    expect(harness.counts.bodyNode).toBe(2);
  });

  it("runs a plain loop body under settings.execution.pinning: false", async () => {
    const harness = await buildHarness();
    const document = loopDocument(
      "loop-positive-plain-settings",
      bodyDocument("loop-positive-plain-settings-body", "none", "bodyNode", "item"),
      { execution: { pinning: false } }
    );
    const result = await harness.engine.execute(document, { items: [1, 2] });
    expect(result.status).toBe("succeeded");
    expect(result.outputs.result).toEqual([1, 2]);
    expect(harness.counts.bodyNode).toBe(2);
  });

  it("runs a plain errorBoundary try/catch/finally structure under top-level pinning: false", async () => {
    const harness = await buildHarness();
    const document = boundaryDocument("boundary-positive-plain", {
      try: failingBodyDocument("boundary-positive-failing-try"),
      catch: bodyDocument("boundary-positive-catch-body", "none", "catchNode"),
      finally: bodyDocument("boundary-positive-finally-body", "none", "finallyNode"),
    });
    const result = await harness.engine.execute(
      document,
      { value: "payload" },
      { pinning: false }
    );
    expect(result.status).toBe("succeeded");
    expect(harness.counts.failing).toBe(1);
    expect(harness.counts.catchNode).toBe(1);
    expect(harness.counts.finallyNode).toBe(1);
  });

  it("runs a manifest-pinnable loop body when pinning is enabled", async () => {
    const harness = await buildHarness();
    const document = loopDocument(
      "loop-positive-manifest-pinnable",
      bodyDocument("loop-positive-manifest-pinnable-body", "manifest", "bodyNode", "item")
    );
    const result = await harness.engine.execute(document, { items: [1, 2] });
    expect(result.status).toBe("succeeded");
    expect(result.outputs.result).toEqual([1, 2]);
    expect(harness.counts.bodyNode).toBe(2);
  });

  it("runs a manifest-pinnable errorBoundary try body when pinning is enabled", async () => {
    const harness = await buildHarness();
    const document = boundaryDocument("boundary-positive-manifest-pinnable", {
      try: bodyDocument("boundary-positive-manifest-try", "manifest"),
    });
    const result = await harness.engine.execute(document, { value: "payload" });
    expect(result.status).toBe("succeeded");
    expect(result.outputs.result).toBe("payload");
    expect(harness.counts.bodyNode).toBe(1);
  });
});
