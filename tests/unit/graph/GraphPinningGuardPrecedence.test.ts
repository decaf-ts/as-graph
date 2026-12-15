/**
 * @module as-graph/tests/unit/graph/GraphPinningGuardPrecedence.test
 * @summary SAA-4701 regression evidence for SAA-4626: F1-F4 fail-closed pinning
 * guard precedence, sub-workflow child selectors, errorBoundary guard
 * propagation, and graphNodeConfig workflow source precedence.
 */
import { describe, it, expect, afterEach } from "@jest/globals";
import type {
  GraphExecutionOptions,
  GraphNodeExecutionRequest,
} from "../../../src/engine/types";
import type {
  GraphNativeDriverFeatures,
  GraphNativeDriverFeaturesInput,
  GraphNodeInstance,
  GraphResolvedNodeManifest,
  GraphWorkflowDocument,
} from "../../../src/shared/graph";
import { mergeGraphNativeFeatures } from "../../../src/shared/graph";
import type {
  GraphBackendExecutionRequest,
  GraphBackendWorkflowStore,
} from "../../../src/engine/execution/GraphExecutionBackend";
import { GraphExecutionBackendRegistry } from "../../../src/engine/execution/GraphExecutionBackendRegistry";
import { LocalGraphExecutionBackend } from "../../../src/engine/execution/LocalGraphExecutionBackend";
import { GraphExecutionContext } from "../../../src/engine/execution/GraphExecutionContext";
import { GraphNodeExecutorRegistry } from "../../../src/engine/registry/GraphNodeExecutorRegistry";
import { registerBuiltInGraphNodes } from "../../../src/engine/catalog/GraphBuiltInRegistrations";
import { defineGraphNode } from "../../../src/engine/catalog/GraphNodeRegistration";
import type { GraphNodeExecutor } from "../../../src/engine/execution/GraphNodeExecutor";
import { ErrorBoundaryFlowNode } from "../../../src/node";
import {
  bootEngine,
  documentEdge,
  documentNode,
  documentPort,
  executeNode,
  freshCatalogue,
  nodeExecutionRequest,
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
type ChildForm = "inline" | "referenced";

interface PinToggleCase {
  label: string;
  unsupported: string[];
  override: GraphNativeDriverFeaturesInput;
  enabledOverride: GraphNativeDriverFeaturesInput;
  read: (features: GraphNativeDriverFeatures | undefined) => unknown;
  expected: false | "off";
}

function nativeFeatures(
  overrides: GraphNativeDriverFeaturesInput
): GraphNativeDriverFeatures {
  return mergeGraphNativeFeatures(undefined, overrides);
}

function slug(value: string): string {
  return value.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "");
}

const PIN_TOGGLES: PinToggleCase[] = [
  {
    label: "pinning.reads: false",
    unsupported: ["pinning.reads"],
    override: { pinning: { reads: false } },
    enabledOverride: { pinning: { reads: true } },
    read: (features) => features?.pinning.reads,
    expected: false,
  },
  {
    label: "pinning.fingerprints: false",
    unsupported: ["pinning.fingerprints"],
    override: { pinning: { fingerprints: false } },
    enabledOverride: { pinning: { fingerprints: true } },
    read: (features) => features?.pinning.fingerprints,
    expected: false,
  },
  {
    label: 'pinning.writes: "off"',
    unsupported: ["pinning.writes"],
    override: { pinning: { writes: "off" } },
    enabledOverride: { pinning: { writes: "auto" } },
    read: (features) => features?.pinning.writes,
    expected: "off",
  },
];

const CHILD_SELECTORS: Array<{
  label: string;
  execution: Record<string, unknown>;
  unsupported: string[];
}> = [
  {
    label: "settings.execution.pinning: false",
    execution: { pinning: false },
    unsupported: ["pinning"],
  },
  {
    label: "settings.execution.native.pinning.reads: false",
    execution: { native: { pinning: { reads: false } } },
    unsupported: ["pinning.reads"],
  },
  {
    label: "settings.execution.native.pinning.fingerprints: false",
    execution: { native: { pinning: { fingerprints: false } } },
    unsupported: ["pinning.fingerprints"],
  },
  {
    label: 'settings.execution.native.pinning.writes: "off"',
    execution: { native: { pinning: { writes: "off" } } },
    unsupported: ["pinning.writes"],
  },
];

const PINNABLE_MODES: PinnableMode[] = ["manifest", "document"];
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

function singleNodeDocument(
  id: string,
  nodeId: string,
  kind: string,
  options: {
    nodeExtra?: Partial<GraphNodeInstance>;
    inputPort?: string;
    execution?: Record<string, unknown>;
  } = {}
): GraphWorkflowDocument {
  const inputPort = options.inputPort ?? "value";
  return {
    id,
    name: id,
    inputs: [documentPort(inputPort)],
    outputs: [documentPort("result")],
    nodes: [
      documentNode(nodeId, kind, {}, options.nodeExtra ?? {}),
    ],
    edges: [
      documentEdge(
        `${id}-in`,
        ["workflow", inputPort],
        ["node", nodeId, "value"]
      ),
      documentEdge(
        `${id}-out`,
        ["node", nodeId, "result"],
        ["workflow", "result"]
      ),
    ],
    ...(options.execution
      ? { settings: { execution: options.execution as never } }
      : {}),
  };
}

function childDocument(
  id: string,
  mode: PinnableMode,
  execution?: Record<string, unknown>
): GraphWorkflowDocument {
  const kind = mode === "manifest" ? "test.pinnable.manifest" : "test.echo";
  return singleNodeDocument(id, "childNode", kind, {
    ...(mode === "document"
      ? { nodeExtra: { metadata: { pinnable: PINNABLE } as never } }
      : {}),
    ...(execution ? { execution } : {}),
  });
}

function pinnableDocument(
  id: string,
  mode: PinnableMode = "document",
  execution?: Record<string, unknown>
): GraphWorkflowDocument {
  const kind = mode === "manifest" ? "test.pinnable.manifest" : "test.echo";
  return singleNodeDocument(id, "node", kind, {
    ...(mode === "document"
      ? { nodeExtra: { metadata: { pinnable: PINNABLE } as never } }
      : {}),
    ...(execution ? { execution } : {}),
  });
}

function autoPinnableDocument(
  id: string,
  execution?: Record<string, unknown>
): GraphWorkflowDocument {
  return singleNodeDocument(id, "autoNode", "test.autopin", {
    nodeExtra: { metadata: { pinnable: PINNABLE_AUTO } as never },
    ...(execution ? { execution } : {}),
  });
}

function loopBodyDocument(id: string, mode: PinnableMode = "none"): GraphWorkflowDocument {
  const kind = mode === "manifest" ? "test.pinnable.manifest" : "test.echo";
  return singleNodeDocument(id, "bodyNode", kind, {
    inputPort: "item",
    ...(mode === "document"
      ? { nodeExtra: { metadata: { pinnable: PINNABLE } as never } }
      : {}),
  });
}

function loopDocument(
  id: string,
  body: GraphWorkflowDocument,
  execution?: Record<string, unknown>
): GraphWorkflowDocument {
  return {
    id,
    name: id,
    inputs: [documentPort("items")],
    outputs: [documentPort("result")],
    nodes: [
      documentNode("loop", "core.loop.foreach", {}, { loop: { body } }),
    ],
    edges: [
      documentEdge(
        `${id}-in`,
        ["workflow", "items"],
        ["node", "loop", "items"]
      ),
      documentEdge(
        `${id}-out`,
        ["node", "loop", "results"],
        ["workflow", "result"]
      ),
    ],
    ...(execution
      ? { settings: { execution: execution as never } }
      : {}),
  };
}

function subWorkflowParent(options: {
  id: string;
  parameters?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  state?: Record<string, unknown>;
  leadingEcho?: boolean;
  execution?: Record<string, unknown>;
}): GraphWorkflowDocument {
  const leadingEcho = options.leadingEcho !== false;
  const subNode = documentNode(
    "sub",
    "core.flow.executeSubWorkflow",
    { mode: "once", inputPort: "value", ...(options.parameters ?? {}) },
    {
      ...(options.metadata
        ? { metadata: options.metadata as never }
        : {}),
      ...(options.state ? { state: options.state as never } : {}),
    }
  );
  const nodes = leadingEcho
    ? [documentNode("before", "test.echo"), subNode]
    : [subNode];
  const edges = leadingEcho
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
    id: options.id,
    name: options.id,
    inputs: [documentPort("value")],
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
  bodies: {
    try: GraphWorkflowDocument;
    catch?: GraphWorkflowDocument;
    finally?: GraphWorkflowDocument;
  },
  execution?: Record<string, unknown>
): GraphWorkflowDocument {
  return {
    id,
    name: id,
    inputs: [documentPort("value")],
    outputs: [documentPort("result")],
    nodes: [
      documentNode("before", "test.echo"),
      documentNode(
        "boundary",
        "core.flow.errorBoundary",
        {},
        { errorBoundary: bodies as never }
      ),
    ],
    edges: [
      documentEdge("b0", ["workflow", "value"], ["node", "before", "value"]),
      documentEdge("b1", ["node", "before", "result"], ["node", "boundary", "value"]),
      documentEdge("b2", ["node", "boundary", "result"], ["workflow", "result"]),
    ],
    ...(execution
      ? { settings: { execution: execution as never } }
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

function requestForDocument(
  harness: Harness,
  documentId: string
): GraphBackendExecutionRequest | undefined {
  return harness.requests.find((request) => request.document.id === documentId);
}

async function expectFailClosed(
  harness: Harness,
  document: GraphWorkflowDocument,
  options: GraphExecutionOptions,
  unsupported: string[]
): Promise<void> {
  await expect(
    harness.engine.execute(document, { value: 1 }, options)
  ).rejects.toMatchObject({
    graphCode: "GRAPH_DRIVER_FEATURE_UNSUPPORTED",
    details: { unsupported },
  });
  expect(harness.counts).toEqual({});
  expect(harness.requests).toHaveLength(0);
}

describe("pinning guard precedence and child selectors (SAA-4701)", () => {
  afterEach(() => {
    GraphExecutionBackendRegistry.clear();
  });

  describe("F1: caller/default native pin toggles survive admission", () => {
    it.each(PIN_TOGGLES)(
      "engine defaultOptions $label survives top-level settings.execution: {}",
      async (toggle) => {
        const harness = await buildHarness({
          defaultOptions: {
            nativeFeatures: nativeFeatures(toggle.override),
          },
        });
        const document = pinnableDocument(
          `f1-defaults-${slug(toggle.label)}`,
          "document",
          {}
        );
        await expectFailClosed(harness, document, {}, toggle.unsupported);
      }
    );

    it.each(PIN_TOGGLES)(
      "caller $label survives top-level settings.execution.driver: local",
      async (toggle) => {
        const harness = await buildHarness();
        const document = pinnableDocument(
          `f1-caller-driver-${slug(toggle.label)}`,
          "document",
          { driver: "local" }
        );
        await expectFailClosed(
          harness,
          document,
          { nativeFeatures: nativeFeatures(toggle.override) },
          toggle.unsupported
        );
      }
    );

    it.each(PIN_TOGGLES)(
      "caller $label survives top-level settings.execution: {} with a pinnable child selecting the local driver",
      async (toggle) => {
        const harness = await buildHarness();
        const child = childDocument(
          `f1-child-${slug(toggle.label)}`,
          "document",
          { driver: "local" }
        );
        const parent = subWorkflowParent({
          id: `f1-parent-${slug(toggle.label)}`,
          parameters: { workflow: child },
          execution: {},
        });
        await expectFailClosed(
          harness,
          parent,
          { nativeFeatures: nativeFeatures(toggle.override) },
          toggle.unsupported
        );
      }
    );

    it.each(PIN_TOGGLES)(
      "defaultOptions $label survives an explicit caller enable in options",
      async (toggle) => {
        const harness = await buildHarness({
          defaultOptions: {
            nativeFeatures: nativeFeatures(toggle.override),
          },
        });
        const document = pinnableDocument(
          `f1-defaults-vs-enabled-${slug(toggle.label)}`,
          "document",
          { driver: "local" }
        );
        await expectFailClosed(
          harness,
          document,
          { nativeFeatures: nativeFeatures(toggle.enabledOverride) },
          toggle.unsupported
        );
      }
    );

    it.each(PIN_TOGGLES)(
      "caller $label survives enabled defaultOptions.nativeFeatures",
      async (toggle) => {
        const harness = await buildHarness({
          defaultOptions: {
            nativeFeatures: nativeFeatures(toggle.enabledOverride),
          },
        });
        const document = pinnableDocument(
          `f1-enabled-defaults-vs-caller-${slug(toggle.label)}`,
          "document",
          { driver: "local" }
        );
        await expectFailClosed(
          harness,
          document,
          { nativeFeatures: nativeFeatures(toggle.override) },
          toggle.unsupported
        );
      }
    );

    it("defaultOptions and caller disabled pin toggles union fail-safe", async () => {
      const harness = await buildHarness({
        defaultOptions: {
          nativeFeatures: nativeFeatures({ pinning: { reads: false } }),
        },
      });
      const document = pinnableDocument(
        "f1-union-defaults-options",
        "document",
        {}
      );
      await expectFailClosed(
        harness,
        document,
        { nativeFeatures: nativeFeatures({ pinning: { writes: "off" } }) },
        ["pinning.reads", "pinning.writes"]
      );
    });

    it("caller disabled pin toggle survives document settings.execution.native enabling it", async () => {
      const harness = await buildHarness();
      const document = pinnableDocument(
        "f1-document-native-enable",
        "document",
        { native: { pinning: { reads: true } } }
      );
      await expectFailClosed(
        harness,
        document,
        { nativeFeatures: nativeFeatures({ pinning: { reads: false } }) },
        ["pinning.reads"]
      );
    });

    it.each(PIN_TOGGLES)(
      "propagates caller $label to a non-pinnable child selecting the local driver",
      async (toggle) => {
        const harness = await buildHarness();
        const child = childDocument(
          `f1-propagation-${slug(toggle.label)}`,
          "none",
          { driver: "local" }
        );
        const parent = subWorkflowParent({
          id: `f1-propagation-parent-${slug(toggle.label)}`,
          parameters: { workflow: child },
        });
        const result = await harness.engine.execute(
          parent,
          { value: 42 },
          { nativeFeatures: nativeFeatures(toggle.override) }
        );
        expect(result.status).toBe("succeeded");
        expect(result.outputs.result).toBe(42);
        expect(harness.counts).toEqual({ before: 1, childNode: 1 });
        const childRequest = requestForDocument(harness, child.id);
        expect(childRequest).toBeDefined();
        expect(toggle.read(childRequest!.options.nativeFeatures)).toBe(
          toggle.expected
        );
      }
    );

    it.each(PIN_TOGGLES)(
      "inherited loop execution preserves caller $label",
      async (toggle) => {
        const harness = await buildHarness();
        const body = loopBodyDocument(
          `f1-loop-body-${slug(toggle.label)}`,
          "none"
        );
        const document = loopDocument(
          `f1-loop-${slug(toggle.label)}`,
          body
        );
        const result = await harness.engine.execute(
          document,
          { items: [1, 2] },
          { nativeFeatures: nativeFeatures(toggle.override) }
        );
        expect(result.status).toBe("succeeded");
        expect(result.outputs.result).toEqual([1, 2]);
        expect(harness.counts.bodyNode).toBe(2);
        const bodyRequest = requestForDocument(harness, body.id);
        expect(bodyRequest).toBeDefined();
        expect(toggle.read(bodyRequest!.options.nativeFeatures)).toBe(
          toggle.expected
        );
      }
    );
  });

  describe("F2: document pinning: true cannot override caller/default false", () => {
    it("caller pinning: false rejects an auto-pinnable node with settings.execution.pinning: true", async () => {
      const harness = await buildHarness();
      const document = autoPinnableDocument(
        "f2-caller-false-top-level",
        { pinning: true }
      );
      await expectFailClosed(
        harness,
        document,
        { pinning: false },
        ["pinning"]
      );
    });

    it("engine defaultOptions.pinning: false rejects an auto-pinnable node with settings.execution.pinning: true", async () => {
      const harness = await buildHarness({
        defaultOptions: { pinning: false },
      });
      const document = autoPinnableDocument(
        "f2-defaults-false-top-level",
        { pinning: true }
      );
      await expectFailClosed(harness, document, {}, ["pinning"]);
    });

    it("caller pinning: false prevents cached/pinned reuse for settings.execution.pinning: true", async () => {
      const harness = await buildHarness();
      const document = autoPinnableDocument("f2-no-cached-reuse", {
        pinning: true,
      });
      const first = await harness.engine.execute(document, { value: 1 });
      expect(first.status).toBe("succeeded");
      expect(first.outputs.result).toBe("run-1");
      expect(harness.counts.autoNode).toBe(1);
      expect(harness.requests).toHaveLength(1);

      await expect(
        harness.engine.execute(document, { value: 1 }, { pinning: false })
      ).rejects.toMatchObject({
        graphCode: "GRAPH_DRIVER_FEATURE_UNSUPPORTED",
        details: { unsupported: ["pinning"] },
      });
      expect(harness.counts.autoNode).toBe(1);
      expect(harness.requests).toHaveLength(1);
    });

    it.each(
      [
        {
          label: "caller pinning: false",
          options: { pinning: false } as GraphExecutionOptions,
          defaultOptions: undefined,
        },
        {
          label: "engine defaultOptions.pinning: false",
          options: {} as GraphExecutionOptions,
          defaultOptions: { pinning: false } as Partial<GraphExecutionOptions>,
        },
      ].flatMap((source) =>
        CHILD_FORMS.map((form) => ({
          label: `sub-workflow parent/child settings.execution.pinning: true is rejected by ${source.label} (${form} child)`,
          source,
          form,
        }))
      )
    )(
      "$label",
      async ({ source, form }) => {
        const child = childDocument(
          `f2-child-${form}-${slug(source.label)}`,
          "document",
          { pinning: true }
        );
        const harness = await buildHarness(
          form === "referenced"
            ? {
                workflowStore: workflowStoreOf([child]),
                ...(source.defaultOptions
                  ? { defaultOptions: source.defaultOptions }
                  : {}),
              }
            : {
                ...(source.defaultOptions
                  ? { defaultOptions: source.defaultOptions }
                  : {}),
              }
        );
        const parent = subWorkflowParent({
          id: `f2-parent-${form}-${slug(source.label)}`,
          parameters:
            form === "inline"
              ? { workflow: child }
              : { workflowId: child.id },
          execution: { pinning: true },
        });
        await expectFailClosed(
          harness,
          parent,
          source.options,
          ["pinning"]
        );
      }
    );
  });

  describe("F3: child's own pinning selector and errorBoundary guard behavior", () => {
    it.each(
      CHILD_SELECTORS.flatMap((selector) =>
        PINNABLE_MODES.flatMap((mode) =>
          CHILD_FORMS.map((form) => ({
            label: `${form} ${mode} pinnable child with ${selector.label} fails at parent pre-execution guard`,
            selector,
            mode,
            form,
          }))
        )
      )
    )(
      "$label",
      async ({ selector, mode, form }) => {
        const child = childDocument(
          `f3-child-${mode}-${form}-${slug(selector.label)}`,
          mode,
          selector.execution
        );
        const harness = await buildHarness(
          form === "referenced"
            ? { workflowStore: workflowStoreOf([child]) }
            : {}
        );
        const parent = subWorkflowParent({
          id: `f3-parent-${mode}-${form}-${slug(selector.label)}`,
          parameters:
            form === "inline"
              ? { workflow: child }
              : { workflowId: child.id },
        });
        await expectFailClosed(harness, parent, {}, selector.unsupported);
        expect(harness.counts.before).toBeUndefined();
        expect(harness.counts.childNode).toBeUndefined();
      }
    );

    it("errorBoundary try body with a guard-rejected sub-workflow child rejects before catch/finally", async () => {
      const harness = await buildHarness();
      const pinnedChild = childDocument(
        "f3-boundary-child",
        "manifest",
        { pinning: false }
      );
      const tryBody = subWorkflowParent({
        id: "f3-boundary-try",
        parameters: { workflow: pinnedChild },
        leadingEcho: false,
      });
      const catchBody = singleNodeDocument(
        "f3-boundary-catch",
        "catchNode",
        "test.echo"
      );
      const finallyBody = singleNodeDocument(
        "f3-boundary-finally",
        "finallyNode",
        "test.echo"
      );
      const parent = boundaryDocument("f3-boundary-parent", {
        try: tryBody,
        catch: catchBody,
        finally: finallyBody,
      });
      await expectFailClosed(harness, parent, {}, ["pinning"]);
      expect(harness.counts.catchNode).toBeUndefined();
      expect(harness.counts.finallyNode).toBeUndefined();
    });

    it("errorBoundary node rethrows GRAPH_DRIVER_FEATURE_UNSUPPORTED and skips catch/finally", async () => {
      const harness = await buildHarness();
      const pinnedChild = childDocument(
        "f3-direct-child",
        "manifest",
        { pinning: false }
      );
      const tryBody = subWorkflowParent({
        id: "f3-direct-try",
        parameters: { workflow: pinnedChild },
        leadingEcho: false,
      });
      const catchBody = singleNodeDocument(
        "f3-direct-catch",
        "catchNode",
        "test.echo"
      );
      const finallyBody = singleNodeDocument(
        "f3-direct-finally",
        "finallyNode",
        "test.echo"
      );
      const boundaryNode: GraphNodeInstance = {
        id: "boundary",
        kind: "core.flow.errorBoundary",
        parameters: {},
        errorBoundary: {
          try: tryBody,
          catch: catchBody,
          finally: finallyBody,
        } as never,
      };
      const document: GraphWorkflowDocument = {
        id: "f3-direct-parent",
        name: "f3-direct-parent",
        inputs: [],
        outputs: [],
        nodes: [],
        edges: [],
      };
      const manifest: GraphResolvedNodeManifest = {
        kind: "core.flow.errorBoundary",
        display: { name: "core.flow.errorBoundary" },
        inputs: [],
        outputs: [],
        parameters: [],
      };
      const context = new GraphExecutionContext(
        "f3-direct-run",
        undefined,
        document.id,
        document,
        boundaryNode,
        manifest,
        ["boundary"],
        async () => {},
        {},
        harness.engine
      );
      await expect(
        Promise.resolve(
          executeNode(
            ErrorBoundaryFlowNode,
            nodeExecutionRequest({ value: 1 }),
            context
          )
        )
      ).rejects.toMatchObject({
        graphCode: "GRAPH_DRIVER_FEATURE_UNSUPPORTED",
        details: { unsupported: ["pinning"] },
      });
      expect(harness.counts).toEqual({});
      expect(harness.requests).toHaveLength(0);
    });
  });

  describe("F4: workflow source precedence metadata -> parameters -> state", () => {
    it("covers an inline child document carried in node.metadata.workflow", async () => {
      const harness = await buildHarness();
      const child = childDocument(
        "f4-metadata-workflow-child",
        "document"
      );
      const parent = subWorkflowParent({
        id: "f4-metadata-workflow-parent",
        metadata: { workflow: child },
      });
      await expectFailClosed(harness, parent, { pinning: false }, ["pinning"]);
      expect(harness.counts.before).toBeUndefined();
    });

    it("covers an inline child document carried in node.state.workflow", async () => {
      const harness = await buildHarness();
      const child = childDocument("f4-state-workflow-child", "document");
      const parent = subWorkflowParent({
        id: "f4-state-workflow-parent",
        state: { workflow: child },
      });
      await expectFailClosed(harness, parent, { pinning: false }, ["pinning"]);
      expect(harness.counts.before).toBeUndefined();
    });

    it.each([
      ["metadata", "workflowId"],
      ["state", "workflowId"],
    ] as const)(
      "covers a referenced child document carried in node.%s.workflowId",
      async (source, field) => {
        const child = childDocument(
          `f4-${source}-workflow-id-child`,
          "document"
        );
        const harness = await buildHarness({
          workflowStore: workflowStoreOf([child]),
        });
        const parent = subWorkflowParent({
          id: `f4-${source}-workflow-id-parent`,
          ...(source === "metadata"
            ? { metadata: { [field]: child.id } }
            : { state: { [field]: child.id } }),
        });
        await expectFailClosed(
          harness,
          parent,
          { pinning: false },
          ["pinning"]
        );
        expect(harness.counts.before).toBeUndefined();
      }
    );

    it("parameters.workflow benign + state.workflow pinnable uses state precedence and rejects pre-execution", async () => {
      const harness = await buildHarness();
      const benignChild = childDocument(
        "f4-precedence-benign-child",
        "none"
      );
      const pinnableChild = childDocument(
        "f4-precedence-pinnable-child",
        "document"
      );
      const parent = subWorkflowParent({
        id: "f4-precedence-parent",
        parameters: { workflow: benignChild as never },
        state: { workflow: pinnableChild as never },
      });
      await expectFailClosed(harness, parent, { pinning: false }, ["pinning"]);
      expect(harness.counts.before).toBeUndefined();
      expect(harness.requests).toHaveLength(0);
    });

    it("metadata.workflow carrying a child with its own pinning selector rejects pre-execution", async () => {
      const harness = await buildHarness();
      const child = childDocument(
        "f4-metadata-selector-child",
        "document",
        { pinning: false }
      );
      const parent = subWorkflowParent({
        id: "f4-metadata-selector-parent",
        metadata: { workflow: child },
      });
      await expectFailClosed(harness, parent, {}, ["pinning"]);
      expect(harness.counts.before).toBeUndefined();
    });
  });

  describe("positive controls", () => {
    it.each(CHILD_SELECTORS)(
      "non-pinnable child with its own $label still runs",
      async (selector) => {
        const harness = await buildHarness();
        const child = childDocument(
          `positive-plain-child-${slug(selector.label)}`,
          "none",
          selector.execution
        );
        const parent = subWorkflowParent({
          id: `positive-plain-parent-${slug(selector.label)}`,
          parameters: { workflow: child },
        });
        const result = await harness.engine.execute(parent, { value: 42 });
        expect(result.status).toBe("succeeded");
        expect(result.outputs.result).toBe(42);
        expect(harness.counts).toEqual({ before: 1, childNode: 1 });
        expect(harness.requests).toHaveLength(2);
      }
    );

    it("preserves independent child driver selection while propagating parent pinning: false", async () => {
      const { engine, a, b, counts } = await buildTwoDriverHarness();
      const child = childDocument("positive-driver-b-child", "none");
      child.settings = { execution: { driver: "driverB" } as never };
      const parent = subWorkflowParent({
        id: "positive-driver-a-parent",
        parameters: { workflow: child },
        execution: { driver: "driverA", pinning: false },
      });
      const result = await engine.execute(parent, { value: 11 });
      expect(result.status).toBe("succeeded");
      expect(result.outputs.result).toBe(11);
      expect(counts).toEqual({ before: 1, childNode: 1 });
      expect(a.requests).toHaveLength(1);
      expect(b.requests).toHaveLength(1);
      expect(a.requests[0].options.metadata).toMatchObject({
        execution: {
          requestedEngineId: "driverA",
          effectiveEngineId: "driverA",
          pinning: false,
        },
      });
      const childRequest = b.requests[0];
      expect(childRequest.document.id).toBe(child.id);
      expect(childRequest.options.pinning).toBe(false);
      expect(childRequest.options.parentRunId).toBe(
        a.requests[0].options.runId
      );
      expect(childRequest.options.metadata).toMatchObject({
        execution: {
          requestedEngineId: "driverB",
          effectiveEngineId: "driverB",
          pinning: false,
        },
      });
    });
  });
});
