/**
 * @module as-graph/tests/unit/graph/GraphSubWorkflowPinningGuard.test
 * @summary SAA-4697 regression evidence for SAA-4626: sub-workflow children
 * (inline and workflowId-referenced) cannot bypass the fail-closed pinning
 * guard. Covers parent-level top-level `pinning: false`, parent
 * `settings.execution.pinning: false`, and all native pin toggles (both direct
 * options and parent selection), for manifest-only and document-declared
 * pinnable nodes, plus positive controls that preserve independent child driver
 * selection and pinning/caching when enabled.
 */
import { describe, it, expect, afterEach } from "@jest/globals";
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
import type { GraphBackendWorkflowStore } from "../../../src/engine/execution/GraphExecutionBackend";
import type { GraphBackendExecutionRequest } from "../../../src/engine/execution/GraphExecutionBackend";
import { GraphExecutionBackendRegistry } from "../../../src/engine/execution/GraphExecutionBackendRegistry";
import { LocalGraphExecutionBackend } from "../../../src/engine/execution/LocalGraphExecutionBackend";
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

const PINNABLE_AUTO = {
  enabled: true,
  strategy: "automatic",
  includeDependencies: false,
} as const;

type PinnableMode = "manifest" | "document" | "none";
type BoundaryBranch = "try" | "catch" | "finally";
type NestedBranch = "loop" | BoundaryBranch;
type ChildForm = "inline" | "referenced";

interface ToggleCase {
  label: string;
  unsupported: string[];
  options?: Partial<GraphExecutionOptions>;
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
  {
    label: "settings.execution.native.pinning.reads: false",
    unsupported: ["pinning.reads"],
    options: {},
    execution: { native: { pinning: { reads: false } } },
  },
  {
    label: "settings.execution.native.pinning.fingerprints: false",
    unsupported: ["pinning.fingerprints"],
    options: {},
    execution: { native: { pinning: { fingerprints: false } } },
  },
  {
    label: 'settings.execution.native.pinning.writes: "off"',
    unsupported: ["pinning.writes"],
    options: {},
    execution: { native: { pinning: { writes: "off" } } },
  },
];

const PINNABLE_MODES: PinnableMode[] = ["manifest", "document"];
const NESTED_BRANCHES: NestedBranch[] = ["loop", "try", "catch", "finally"];
const CHILD_FORMS: ChildForm[] = ["inline", "referenced"];

interface Captured {
  backend: LocalGraphExecutionBackend;
  requests: GraphBackendExecutionRequest[];
}

function capture(backend: LocalGraphExecutionBackend): Captured {
  const requests: GraphBackendExecutionRequest[] = [];
  const original = backend.execute.bind(backend);
  jest.spyOn(backend, "execute").mockImplementation(async (request) => {
    requests.push(request);
    return original(request);
  });
  return { backend, requests };
}

function executionOf(
  request: GraphBackendExecutionRequest
): Record<string, unknown> {
  return (request.options.metadata as { execution: Record<string, unknown> })
    .execution;
}

interface Harness {
  engine: Awaited<ReturnType<typeof bootEngine>>;
  requests: GraphBackendExecutionRequest[];
  counts: Record<string, number>;
}

async function buildHarness(
  options: {
    workflowStore?: GraphBackendWorkflowStore;
    defaultOptions?: Partial<GraphExecutionOptions>;
  } = {}
): Promise<Harness> {
  const catalogue = freshCatalogue();
  const counts: Record<string, number> = {};
  const echoExecutor: GraphNodeExecutor = {
    execute: (request: GraphNodeExecutionRequest) => {
      counts[request.nodeId] = (counts[request.nodeId] ?? 0) + 1;
      return { result: request.inputs.value };
    },
  };
  const autoPinExecutor: GraphNodeExecutor = {
    execute: (request: GraphNodeExecutionRequest) => {
      counts[request.nodeId] = (counts[request.nodeId] ?? 0) + 1;
      return { result: `run-${counts[request.nodeId]}` };
    },
  };
  const register = async (
    kind: string,
    executor: GraphNodeExecutor = echoExecutor,
    manifestMetadata?: Record<string, unknown>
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
  await register("test.echo");
  await register("test.pinnable.manifest", echoExecutor, {
    pinnable: PINNABLE,
  });
  await register("test.autopin", autoPinExecutor);

  const captured = capture(new LocalGraphExecutionBackend());
  const engine = await bootEngine({
    registry: new GraphNodeExecutorRegistry(catalogue),
    backend: captured.backend,
    defaultEngineId: "local",
    authEnabled: false,
    ...(options.workflowStore ? { workflowStore: options.workflowStore } : {}),
    ...(options.defaultOptions
      ? { defaultOptions: options.defaultOptions }
      : {}),
  });
  await registerBuiltInGraphNodes(catalogue);
  return { engine, requests: captured.requests, counts };
}

async function buildTwoDriverHarness(): Promise<{
  engine: Awaited<ReturnType<typeof bootEngine>>;
  a: Captured;
  b: Captured;
  counts: Record<string, number>;
}> {
  const catalogue = freshCatalogue();
  const counts: Record<string, number> = {};
  const echoExecutor: GraphNodeExecutor = {
    execute: (request: GraphNodeExecutionRequest) => {
      counts[request.nodeId] = (counts[request.nodeId] ?? 0) + 1;
      return { result: request.inputs.value };
    },
  };
  await catalogue.register(
    defineGraphNode({
      manifest: {
        kind: "test.echo",
        display: { name: "test.echo" },
        inputs: [{ id: "value", label: "value", direction: "input" }],
        outputs: [{ id: "result", label: "result", direction: "output" }],
        parameters: [],
      },
      executor: echoExecutor,
    })
  );
  const a = capture(new LocalGraphExecutionBackend());
  const b = capture(new LocalGraphExecutionBackend());
  GraphExecutionBackendRegistry.unregister("local");
  GraphExecutionBackendRegistry.register("driverA", a.backend);
  GraphExecutionBackendRegistry.register("driverB", b.backend);
  const engine = await bootEngine({
    registry: new GraphNodeExecutorRegistry(catalogue),
    backend: a.backend,
    drivers: [b.backend],
    defaultEngineId: "driverA",
    authEnabled: false,
  });
  await registerBuiltInGraphNodes(catalogue);
  return { engine, a, b, counts };
}

function childNode(mode: PinnableMode, id = "childNode"): GraphNodeInstance {
  const kind = mode === "manifest" ? "test.pinnable.manifest" : "test.echo";
  return documentNode(
    id,
    kind,
    {},
    mode === "document" ? { metadata: { pinnable: PINNABLE } } : {}
  );
}

function childDocument(
  id: string,
  mode: PinnableMode,
  options: { leadingEcho?: boolean; inputPort?: string } = {}
): GraphWorkflowDocument {
  const inputPort = options.inputPort ?? "value";
  const nodes = options.leadingEcho
    ? [
        documentNode("childBefore", "test.echo"),
        childNode(mode),
      ]
    : [childNode(mode)];
  const edges = options.leadingEcho
    ? [
        documentEdge("c0", ["workflow", "value"], ["node", "childBefore", "value"]),
        documentEdge(
          "c1",
          ["node", "childBefore", "result"],
          ["node", "childNode", "value"]
        ),
        documentEdge(
          "c2",
          ["node", "childNode", "result"],
          ["workflow", "result"]
        ),
      ]
    : [
        documentEdge(
          "c0",
          ["workflow", inputPort],
          ["node", "childNode", "value"]
        ),
        documentEdge(
          "c1",
          ["node", "childNode", "result"],
          ["workflow", "result"]
        ),
      ];
  return {
    id,
    name: id,
    inputs: [documentPort(inputPort)],
    outputs: [documentPort("result")],
    nodes,
    edges,
  };
}

function autoPinChildDocument(id: string): GraphWorkflowDocument {
  return {
    id,
    name: id,
    inputs: [documentPort("value")],
    outputs: [documentPort("result")],
    nodes: [
      documentNode(
        "autoNode",
        "test.autopin",
        {},
        { metadata: { pinnable: PINNABLE_AUTO } }
      ),
    ],
    edges: [
      documentEdge("c0", ["workflow", "value"], ["node", "autoNode", "value"]),
      documentEdge(
        "c1",
        ["node", "autoNode", "result"],
        ["workflow", "result"]
      ),
    ],
  };
}

function nestedLoopChild(id: string, innerBody: GraphWorkflowDocument): GraphWorkflowDocument {
  return {
    id,
    name: id,
    inputs: [documentPort("item")],
    outputs: [documentPort("result")],
    nodes: [
      documentNode(
        "innerLoop",
        "core.loop.foreach",
        {},
        { loop: { body: innerBody } }
      ),
    ],
    edges: [
      documentEdge("n0", ["workflow", "item"], ["node", "innerLoop", "items"]),
      documentEdge(
        "n1",
        ["node", "innerLoop", "results"],
        ["workflow", "result"]
      ),
    ],
  };
}

function nestedBoundaryChild(
  id: string,
  branch: BoundaryBranch,
  body: GraphWorkflowDocument
): GraphWorkflowDocument {
  const plainTry = childDocument(`${id}-plain-try`, "none");
  const errorBoundary =
    branch === "try"
      ? { try: body }
      : branch === "catch"
        ? { try: plainTry, catch: body }
        : { try: plainTry, finally: body };
  return {
    id,
    name: id,
    inputs: [documentPort("value")],
    outputs: [documentPort("result")],
    nodes: [
      documentNode(
        "boundary",
        "core.flow.errorBoundary",
        {},
        { errorBoundary: errorBoundary as never }
      ),
    ],
    edges: [
      documentEdge("b0", ["workflow", "value"], ["node", "boundary", "value"]),
      documentEdge(
        "b1",
        ["node", "boundary", "result"],
        ["workflow", "result"]
      ),
    ],
  };
}

function subWorkflowParent(
  parameters: Record<string, unknown>,
  options: {
    id?: string;
    leadingEcho?: boolean;
    execution?: Record<string, unknown>;
  } = {}
): GraphWorkflowDocument {
  const id = options.id ?? "parent-wf";
  const nodes = options.leadingEcho
    ? [
        documentNode("before", "test.echo"),
        documentNode("sub", "core.flow.executeSubWorkflow", {
          mode: "once",
          inputPort: "value",
          ...parameters,
        }),
      ]
    : [
        documentNode("sub", "core.flow.executeSubWorkflow", {
          mode: "once",
          inputPort: "value",
          ...parameters,
        }),
      ];
  const edges = options.leadingEcho
    ? [
        documentEdge("p0", ["workflow", "value"], ["node", "before", "value"]),
        documentEdge("p1", ["node", "before", "result"], ["node", "sub", "value"]),
        documentEdge("p2", ["node", "sub", "result"], ["workflow", "result"]),
      ]
    : [
        documentEdge("p0", ["workflow", "value"], ["node", "sub", "value"]),
        documentEdge("p1", ["node", "sub", "result"], ["workflow", "result"]),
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

function workflowStoreOf(
  documents: GraphWorkflowDocument[]
): GraphBackendWorkflowStore {
  const byId = new Map(documents.map((doc) => [doc.id, doc]));
  return {
    listWorkflows: async () =>
      documents.map((doc) => ({ workflowId: doc.id, name: doc.name })),
    getDocument: async (workflowId: string) => {
      const document = byId.get(workflowId);
      if (!document) {
        throw new Error(`unknown workflow '${workflowId}'`);
      }
      return document;
    },
  };
}

function requestOptionsForChild(
  harness: Harness,
  childId: string
): GraphBackendExecutionRequest {
  return harness.requests.find((request) => request.document.id === childId)!;
}

async function expectFailClosed(
  harness: Harness,
  document: GraphWorkflowDocument,
  toggle: ToggleCase,
  inputs: Record<string, unknown>
): Promise<void> {
  await expect(
    harness.engine.execute(
      document,
      inputs,
      (toggle.options ?? {}) as GraphExecutionOptions
    )
  ).rejects.toMatchObject({
    graphCode: "GRAPH_DRIVER_FEATURE_UNSUPPORTED",
    details: { unsupported: toggle.unsupported },
  });
  expect(harness.counts).toEqual({});
  expect(harness.requests).toHaveLength(0);
}

describe("sub-workflow pinning guard propagation and traversal (SAA-4697)", () => {
  afterEach(() => {
    GraphExecutionBackendRegistry.clear();
  });

  it.each(TOGGLES)(
    "inline child fails closed before any parent/child node runs for $label",
    async (toggle) => {
      const harness = await buildHarness();
      const child = childDocument("inline-child-document", "document");
      const parent = subWorkflowParent(
        { workflow: child },
        {
          leadingEcho: true,
          ...(toggle.execution ? { execution: toggle.execution } : {}),
        }
      );
      await expectFailClosed(harness, parent, toggle, { value: 1 });
    }
  );

  it.each(TOGGLES)(
    "workflowId-referenced child fails closed before any parent/child node runs for $label",
    async (toggle) => {
      const child = childDocument("referenced-child-document", "document");
      const harness = await buildHarness({
        workflowStore: workflowStoreOf([child]),
      });
      const parent = subWorkflowParent(
        { workflowId: child.id },
        {
          leadingEcho: true,
          ...(toggle.execution ? { execution: toggle.execution } : {}),
        }
      );
      await expectFailClosed(harness, parent, toggle, { value: 1 });
    }
  );

  it.each(TOGGLES)(
    "inline child with manifest-only pinnable metadata fails closed for $label",
    async (toggle) => {
      const harness = await buildHarness();
      const child = childDocument("inline-manifest-child", "manifest");
      const parent = subWorkflowParent(
        { workflow: child },
        {
          leadingEcho: true,
          ...(toggle.execution ? { execution: toggle.execution } : {}),
        }
      );
      await expectFailClosed(harness, parent, toggle, { value: 1 });
    }
  );

  it.each(TOGGLES)(
    "workflowId-referenced child with manifest-only pinnable metadata fails closed for $label",
    async (toggle) => {
      const child = childDocument("referenced-manifest-child", "manifest");
      const harness = await buildHarness({
        workflowStore: workflowStoreOf([child]),
      });
      const parent = subWorkflowParent(
        { workflowId: child.id },
        {
          leadingEcho: true,
          ...(toggle.execution ? { execution: toggle.execution } : {}),
        }
      );
      await expectFailClosed(harness, parent, toggle, { value: 1 });
    }
  );

  it.each(PINNABLE_MODES.flatMap((mode) =>
    CHILD_FORMS.map((form) => [mode, form] as [PinnableMode, ChildForm])
  ))(
    "%s child (%s) fails closed under top-level pinning: false with no parent selection",
    async (mode, form) => {
      const child = childDocument(`no-selection-${form}-${mode}`, mode);
      const harness = await buildHarness(
        form === "referenced"
          ? { workflowStore: workflowStoreOf([child]) }
          : {}
      );
      const parent = subWorkflowParent(
        form === "inline" ? { workflow: child } : { workflowId: child.id },
        { leadingEcho: true }
      );
      const toggle: ToggleCase = {
        label: "top-level pinning: false",
        unsupported: ["pinning"],
        options: { pinning: false },
      };
      await expectFailClosed(harness, parent, toggle, { value: 1 });
      expect(harness.counts.before).toBeUndefined();
      expect(harness.counts.childNode).toBeUndefined();
    }
  );

  it.each(NESTED_BRANCHES)(
    "nested sub-workflow -> %s with manifest-only pinnable descendant fails closed before any node runs",
    async (branch) => {
      const child =
        branch === "loop"
          ? nestedLoopChild(
              "nested-loop-child",
              childDocument("nested-loop-body", "manifest", {
                inputPort: "item",
              })
            )
          : nestedBoundaryChild(
              `nested-boundary-child-${branch}`,
              branch,
              childDocument(`nested-${branch}-pinnable-body`, "manifest")
            );
      const harness = await buildHarness();
      const parent = subWorkflowParent(
        { workflow: child },
        { leadingEcho: true, execution: { pinning: false } }
      );
      await expectFailClosed(
        harness,
        parent,
        {
          label: "settings.execution.pinning: false",
          unsupported: ["pinning"],
          options: {},
          execution: { pinning: false },
        },
        { value: branch === "loop" ? [1] : 1 }
      );
    }
  );

  it("nested sub-workflow -> referenced second sub-workflow with manifest-only pinnable descendant fails closed before any node runs", async () => {
    const grandchild = childDocument("nested-grandchild-pinnable", "manifest");
    const child = subWorkflowParent(
      { workflowId: grandchild.id },
      { id: "nested-middle-child", leadingEcho: true }
    );
    const harness = await buildHarness({
      workflowStore: workflowStoreOf([grandchild]),
    });
    const parent = subWorkflowParent(
      { workflow: child },
      { leadingEcho: true, execution: { pinning: false } }
    );
    await expectFailClosed(
      harness,
      parent,
      {
        label: "settings.execution.pinning: false",
        unsupported: ["pinning"],
        options: {},
        execution: { pinning: false },
      },
      { value: 1 }
    );
  });

  it("nested sub-workflow -> referenced second sub-workflow with document-declared pinnable descendant fails closed under native pin toggles", async () => {
    const grandchild = childDocument("nested-grandchild-document", "document");
    const child = subWorkflowParent(
      { workflowId: grandchild.id },
      { id: "nested-middle-child-native", leadingEcho: true }
    );
    const harness = await buildHarness({
      workflowStore: workflowStoreOf([grandchild]),
    });
    const parent = subWorkflowParent(
      { workflow: child },
      {
        leadingEcho: true,
        execution: { native: { pinning: { reads: false } } },
      }
    );
    await expectFailClosed(
      harness,
      parent,
      {
        label: "settings.execution.native.pinning.reads: false",
        unsupported: ["pinning.reads"],
        options: {},
        execution: { native: { pinning: { reads: false } } },
      },
      { value: 1 }
    );
  });

  it.each(CHILD_FORMS)(
    "non-pinnable %s child succeeds under top-level pinning: false and receives pinning: false",
    async (form) => {
      const child = childDocument(`plain-child-options-${form}`, "none");
      const harness = await buildHarness(
        form === "referenced"
          ? { workflowStore: workflowStoreOf([child]) }
          : {}
      );
      const parent = subWorkflowParent(
        form === "inline" ? { workflow: child } : { workflowId: child.id },
        { id: `plain-parent-options-${form}`, leadingEcho: true }
      );

      const result = await harness.engine.execute(
        parent,
        { value: 42 },
        { pinning: false }
      );

      expect(result.status).toBe("succeeded");
      expect(result.outputs.result).toBe(42);
      expect(harness.counts).toEqual({ before: 1, childNode: 1 });
      const childRequest = requestOptionsForChild(harness, child.id);
      expect(childRequest).toBeDefined();
      expect(childRequest.options.pinning).toBe(false);
      expect(executionOf(childRequest)).toMatchObject({
        effectiveEngineId: "local",
        pinning: false,
      });
    }
  );

  it.each(CHILD_FORMS)(
    "non-pinnable %s child succeeds under settings.execution.pinning: false and receives pinning: false",
    async (form) => {
      const child = childDocument(`plain-child-settings-${form}`, "none");
      const harness = await buildHarness(
        form === "referenced"
          ? { workflowStore: workflowStoreOf([child]) }
          : {}
      );
      const parent = subWorkflowParent(
        form === "inline" ? { workflow: child } : { workflowId: child.id },
        {
          id: `plain-parent-settings-${form}`,
          leadingEcho: true,
          execution: { pinning: false },
        }
      );

      const result = await harness.engine.execute(parent, { value: 7 });

      expect(result.status).toBe("succeeded");
      expect(result.outputs.result).toBe(7);
      expect(harness.counts).toEqual({ before: 1, childNode: 1 });
      const parentRequest = harness.requests.find(
        (request) => request.document.id === parent.id
      )!;
      const childRequest = requestOptionsForChild(harness, child.id);
      expect(parentRequest.options.pinning).toBe(false);
      expect(childRequest.options.pinning).toBe(false);
      expect(executionOf(childRequest)).toMatchObject({ pinning: false });
    }
  );

  it("propagates disabled parent native pin toggles to a non-pinnable child execution", async () => {
    const child = childDocument("plain-child-native-propagation", "none");
    const harness = await buildHarness();
    const parent = subWorkflowParent(
      { workflow: child },
      {
        id: "plain-parent-native-propagation",
        execution: { native: { pinning: { reads: false } } },
      }
    );

    const result = await harness.engine.execute(parent, { value: 5 });

    expect(result.status).toBe("succeeded");
    expect(result.outputs.result).toBe(5);
    const childRequest = requestOptionsForChild(harness, child.id);
    expect(childRequest.options.nativeFeatures?.pinning.reads).toBe(false);
    expect(executionOf(childRequest)).toMatchObject({
      effectiveEngineId: "local",
    });
  });

  it("preserves independent child driver selection while propagating parent pinning: false", async () => {
    const { engine, a, b, counts } = await buildTwoDriverHarness();
    const child = childDocument("driver-b-child", "none");
    child.settings = { execution: { driver: "driverB" } as never };
    const parent = subWorkflowParent(
      { workflow: child },
      {
        id: "driver-a-parent",
        leadingEcho: true,
        execution: { driver: "driverA", pinning: false },
      }
    );

    const result = await engine.execute(parent, { value: 11 });

    expect(result.status).toBe("succeeded");
    expect(result.outputs.result).toBe(11);
    expect(counts).toEqual({ before: 1, childNode: 1 });
    expect(a.requests).toHaveLength(1);
    expect(b.requests).toHaveLength(1);
    expect(executionOf(a.requests[0])).toMatchObject({
      requestedEngineId: "driverA",
      effectiveEngineId: "driverA",
      pinning: false,
    });
    const childRequest = b.requests[0];
    expect(childRequest.document.id).toBe(child.id);
    expect(childRequest.options.pinning).toBe(false);
    expect(childRequest.options.parentRunId).toBe(
      a.requests[0].options.runId
    );
    expect(executionOf(childRequest)).toMatchObject({
      requestedEngineId: "driverB",
      effectiveEngineId: "driverB",
      pinning: false,
    });
  });

  it.each(PINNABLE_MODES)(
    "runs a pinnable inline %s child when pinning is enabled",
    async (mode) => {
      const child = childDocument(`pinnable-enabled-${mode}`, mode);
      const harness = await buildHarness();
      const parent = subWorkflowParent(
        { workflow: child },
        { id: `pinnable-enabled-parent-${mode}`, leadingEcho: true }
      );

      const result = await harness.engine.execute(parent, { value: 9 });

      expect(result.status).toBe("succeeded");
      expect(result.outputs.result).toBe(9);
      expect(harness.counts).toEqual({ before: 1, childNode: 1 });
      const childRequest = requestOptionsForChild(harness, child.id);
      expect(childRequest.options.pinning).not.toBe(false);
    }
  );

  it("auto-pin and caching work for a pinnable child when pinning is enabled", async () => {
    const child = autoPinChildDocument("auto-pin-child");
    const harness = await buildHarness();
    const parent = subWorkflowParent(
      { workflow: child },
      { id: "auto-pin-parent" }
    );

    const first = await harness.engine.execute(parent, { value: 1 });
    expect(first.status).toBe("succeeded");
    expect(first.outputs.result).toBe("run-1");
    expect(harness.counts.autoNode).toBe(1);

    const second = await harness.engine.execute(parent, { value: 1 });
    expect(second.status).toBe("succeeded");
    expect(second.outputs.result).toBe("run-1");
    expect(harness.counts.autoNode).toBe(1);
  });

  it("runs a pinnable workflowId-referenced child when pinning is enabled", async () => {
    const child = childDocument("pinnable-referenced-enabled", "document");
    const harness = await buildHarness({
      workflowStore: workflowStoreOf([child]),
    });
    const parent = subWorkflowParent(
      { workflowId: child.id },
      { id: "pinnable-referenced-parent" }
    );

    const result = await harness.engine.execute(parent, { value: 13 });

    expect(result.status).toBe("succeeded");
    expect(result.outputs.result).toBe(13);
    expect(harness.counts).toEqual({ childNode: 1 });
  });
});
