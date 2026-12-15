/**
 * @module as-graph/tests/integration/graph/graphExecutionSubWorkflowRouting.test
 * @summary SAA-4587 evidence for the §10.6 sub-workflow boundary: a
 * `core.flow.executeSubWorkflow` child is a distinct run (`runId`/`parentRunId`)
 * that resolves its own driver, so a parent on driver A can run a child that
 * declares driver B. A loop body, which is not a run, inherits the parent driver.
 */
import { describe, it, expect, afterEach } from "@jest/globals";
import type { GraphBackendExecutionRequest } from "../../../src/engine/execution/GraphExecutionBackend";
import { GraphExecutionBackendRegistry } from "../../../src/engine/execution/GraphExecutionBackendRegistry";
import { LocalGraphExecutionBackend } from "../../../src/engine/execution/LocalGraphExecutionBackend";
import { GraphExecutionEngine } from "../../../src/engine/execution/GraphExecutionEngine";
import { GraphNodeExecutorRegistry } from "../../../src/engine/registry/GraphNodeExecutorRegistry";
import { registerBuiltInGraphNodes } from "../../../src/engine/catalog/GraphBuiltInRegistrations";
import type { GraphWorkflowDocument } from "../../../src/shared/graph";
import {
  bootEngine,
  documentEdge,
  documentNode,
  documentPort,
  freshCatalogue,
} from "../../unit/graph/engine-fixtures";

interface Captured {
  backend: LocalGraphExecutionBackend;
  requests: GraphBackendExecutionRequest[];
}

/** Wraps a real local backend so its `execute` calls are observable. */
function capture(backend: LocalGraphExecutionBackend): Captured {
  const requests: GraphBackendExecutionRequest[] = [];
  const original = backend.execute.bind(backend);
  jest.spyOn(backend, "execute").mockImplementation(async (request) => {
    requests.push(request);
    return original(request);
  });
  return { backend, requests };
}

async function bootTwoLocalDrivers(defaultId: "driverA" | "driverB" = "driverA"): Promise<{
  engine: GraphExecutionEngine;
  a: Captured;
  b: Captured;
}> {
  const catalogue = freshCatalogue();
  const a = capture(new LocalGraphExecutionBackend());
  const b = capture(new LocalGraphExecutionBackend());
  // Both constructors self-register under the built-in `local` flavour; drop
  // that alias so each backend resolves to exactly its explicit driver id.
  GraphExecutionBackendRegistry.unregister("local");
  GraphExecutionBackendRegistry.register("driverA", a.backend);
  GraphExecutionBackendRegistry.register("driverB", b.backend);
  const engine = await bootEngine({
    registry: new GraphNodeExecutorRegistry(catalogue),
    backend: defaultId === "driverA" ? a.backend : b.backend,
    drivers: [defaultId === "driverA" ? b.backend : a.backend],
    defaultEngineId: defaultId,
    authEnabled: false,
  });
  await registerBuiltInGraphNodes(catalogue);
  return { engine, a, b };
}

function executionOf(request: GraphBackendExecutionRequest): Record<string, unknown> {
  return (request.options.metadata as { execution: Record<string, unknown> })
    .execution;
}

function delayChild(id = "child-wf"): GraphWorkflowDocument {
  return {
    id,
    name: id,
    inputs: [documentPort("value")],
    outputs: [documentPort("result")],
    nodes: [documentNode("echo", "core.flow.delay", {})],
    edges: [
      documentEdge("c0", ["workflow", "value"], ["node", "echo", "value"]),
      documentEdge("c1", ["node", "echo", "value"], ["workflow", "result"]),
    ],
  };
}

function subWorkflowParent(child: GraphWorkflowDocument): GraphWorkflowDocument {
  return {
    id: "parent-wf",
    name: "parent-wf",
    inputs: [documentPort("value")],
    outputs: [documentPort("result")],
    nodes: [
      documentNode("sub", "core.flow.executeSubWorkflow", {
        workflow: child,
        mode: "once",
      }),
    ],
    edges: [
      documentEdge("p0", ["workflow", "value"], ["node", "sub", "value"]),
      documentEdge("p1", ["node", "sub", "result"], ["workflow", "result"]),
    ],
    settings: { execution: { driver: "driverA" } as never },
  };
}

function foreachBody(): GraphWorkflowDocument {
  return {
    id: "foreach-body",
    name: "foreach-body",
    inputs: [documentPort("item")],
    outputs: [documentPort("result")],
    nodes: [documentNode("echo", "core.flow.delay", {})],
    edges: [
      documentEdge("b0", ["workflow", "item"], ["node", "echo", "value"]),
      documentEdge("b1", ["node", "echo", "value"], ["workflow", "result"]),
    ],
  };
}

function foreachParent(body: GraphWorkflowDocument): GraphWorkflowDocument {
  return {
    id: "foreach-parent",
    name: "foreach-parent",
    inputs: [documentPort("items")],
    outputs: [documentPort("result")],
    nodes: [
      documentNode(
        "loop",
        "core.loop.foreach",
        { itemPort: "item", resultPort: "result" },
        { loop: { body } }
      ),
    ],
    edges: [
      documentEdge("f0", ["workflow", "items"], ["node", "loop", "items"]),
      documentEdge("f1", ["node", "loop", "completed"], ["workflow", "result"]),
    ],
    settings: { execution: { driver: "driverA" } as never },
  };
}

describe("sub-workflow boundary routing (SAA-4582 §2.5.7)", () => {
  afterEach(() => {
    GraphExecutionBackendRegistry.clear();
  });

  it("runs a child declaring driver B on B with its own runId and parentRunId", async () => {
    const { engine, a, b } = await bootTwoLocalDrivers("driverA");
    const child = delayChild();
    child.settings = { execution: { driver: "driverB" } as never };
    const parent = subWorkflowParent(child);

    const result = await engine.execute(parent, { value: 42 });

    expect(result.status).toBe("succeeded");
    // The parent ran on A; the child ran on B.
    expect(a.requests).toHaveLength(1);
    expect(b.requests).toHaveLength(1);
    expect(executionOf(a.requests[0])).toMatchObject({
      requestedEngineId: "driverA",
      effectiveEngineId: "driverA",
    });
    expect(executionOf(b.requests[0])).toMatchObject({
      requestedEngineId: "driverB",
      effectiveEngineId: "driverB",
    });

    const parentRunId = a.requests[0].options.runId;
    const childOptions = b.requests[0].options;
    expect(childOptions.runId).toBeDefined();
    expect(childOptions.runId).not.toBe(parentRunId);
    expect(childOptions.parentRunId).toBe(parentRunId);
    expect(b.requests[0].document.id).toBe("child-wf");
    expect(result.outputs.result).toBe(42);
  });

  it("runs a loop body on the parent driver instead of the deployment default", async () => {
    // Deployment default is B; the parent explicitly selects A. A loop body is
    // not a run and must inherit the parent driver (A), not the default (B).
    const { engine, a, b } = await bootTwoLocalDrivers("driverB");
    const parent = foreachParent(foreachBody());

    const result = await engine.execute(parent, { items: [1, 2] });

    expect(result.status).toBe("succeeded");
    // Parent loop node executes once on A; the body runs per iteration on A too.
    expect(a.requests.length).toBeGreaterThanOrEqual(1);
    expect(b.requests).toHaveLength(0);
    for (const request of a.requests) {
      expect(executionOf(request)).toMatchObject({
        requestedEngineId: "driverA",
        effectiveEngineId: "driverA",
      });
    }
    expect(result.outputs.result).toEqual([1, 2]);
  });

  it("propagates the parent's resolved selectors to inherited loop-body executions", async () => {
    const { engine, a, b } = await bootTwoLocalDrivers("driverB");
    const parent = foreachParent(foreachBody());
    parent.settings = {
      execution: {
        driver: "driverA",
        observability: "off",
        replay: false,
        cacheLedger: false,
        pinning: false,
      } as never,
    };

    const result = await engine.execute(parent, { items: [1, 2] });

    expect(result.status).toBe("succeeded");
    expect(b.requests).toHaveLength(0);
    const parentRequest = a.requests.find(
      (request) => request.document.id === "foreach-parent"
    );
    const bodyRequests = a.requests.filter(
      (request) => request.document.id === "foreach-body"
    );
    expect(parentRequest).toBeDefined();
    expect(bodyRequests.length).toBeGreaterThanOrEqual(1);
    for (const request of [parentRequest!, ...bodyRequests]) {
      expect(request.options.observability).toEqual({ level: "off" });
      expect(request.options.replay).toBe(false);
      expect(request.options.cacheLedger).toBe(false);
      expect(request.options.pinning).toBe(false);
      expect(executionOf(request)).toMatchObject({
        requestedEngineId: "driverA",
        effectiveEngineId: "driverA",
        observability: { level: "off" },
        replay: false,
        cacheLedger: false,
        pinning: false,
      });
    }
  });
});
