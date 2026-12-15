/**
 * @module as-graph/tests/integration/graph/graphExecutionDriverRouting.test
 * @summary SAA-4587 evidence: the real `GraphExecutionEngine` resolves a
 * workflow's execution selection at admission and delegates the run to the
 * matching registered backend, records requested/effective ids + source, emits
 * the admission events, and keeps the deployment default for workflows that opt
 * in to nothing.
 */
import { describe, it, expect, afterEach } from "@jest/globals";
import { Model, model } from "@decaf-ts/decorator-validation";
import {
  GraphExecutionEventType,
  GraphExecutionStatus,
  type GraphWorkflowDocument,
} from "../../../src/shared/graph";
import { GraphExecutionEngine } from "../../../src/engine/execution/GraphExecutionEngine";
import { GraphExecutionBackendRegistry } from "../../../src/engine/execution/GraphExecutionBackendRegistry";
import type {
  GraphBackendExecutionRequest,
  GraphExecutionBackend,
} from "../../../src/engine/execution/GraphExecutionBackend";
import type { GraphExecutionEvent, GraphExecutionResult } from "../../../src/engine/types";
import { GraphNodeExecutorRegistry } from "../../../src/engine/registry/GraphNodeExecutorRegistry";
import {
  bootEngine,
  demoCatalogue,
  linearDocument,
} from "../../unit/graph/engine-fixtures";
import {
  config,
  driver,
  GRAPH_EXECUTION_RESOLVER_KEY,
  GraphExecutionResolverRegistry,
  graph,
  graphDecoratedWorkflowCompiler,
  port,
  PortDirection,
} from "../../../src/shared/graph";

interface StubBackend extends GraphExecutionBackend {
  calls: GraphBackendExecutionRequest[];
}

/** A routable stub backend that records every execution request and succeeds. */
function stubBackend(): StubBackend {
  const calls: GraphBackendExecutionRequest[] = [];
  const backend = {
    local: true,
    codeMode: "hostSide",
    calls,
    initialize: async () => undefined,
    execute: async (request: GraphBackendExecutionRequest) => {
      calls.push(request);
      const result: GraphExecutionResult = {
        runId: request.options.runId as string,
        workflowId: request.document.id || request.document.name,
        status: GraphExecutionStatus.SUCCEEDED,
        document: request.document,
        inputs: request.inputs,
        outputs: {},
        nodeResults: {},
        events: [],
        startedAt: new Date(),
        metadata: request.options.metadata,
      };
      return result;
    },
  };
  return backend as unknown as StubBackend;
}

function withExecution(
  document: GraphWorkflowDocument,
  execution: Record<string, unknown>
): GraphWorkflowDocument {
  return { ...document, settings: { execution: execution as never } };
}

async function bootRoutedEngine(): Promise<{
  engine: GraphExecutionEngine;
  alpha: StubBackend;
  beta: StubBackend;
  events: GraphExecutionEvent[];
}> {
  const alpha = stubBackend();
  const beta = stubBackend();
  GraphExecutionBackendRegistry.register("alpha", alpha);
  GraphExecutionBackendRegistry.register("beta", beta);
  const catalogue = await demoCatalogue();
  const engine = await bootEngine({
    registry: new GraphNodeExecutorRegistry(catalogue),
    backend: alpha,
    drivers: [beta],
    defaultEngineId: "alpha",
    knownDriverIds: ["gamma"],
  });
  const events: GraphExecutionEvent[] = [];
  engine.observe({
    refresh: async (event) => {
      events.push(event);
    },
  });
  return { engine, alpha, beta, events };
}

function executionMetadata(result: GraphExecutionResult): Record<string, unknown> {
  return (result.metadata as { execution: Record<string, unknown> }).execution;
}

@graph("e2e-driver-admission-wf", {
  kind: "core.workflow.e2e-driver-admission",
  nodes: [
    { id: "adder", kind: "math.add" },
    { id: "multiplier", kind: "math.multiply" },
  ],
  relations: [
    { source: "workflow", sourcePort: "a", target: "adder", targetPort: "a" },
    { source: "workflow", sourcePort: "b", target: "adder", targetPort: "b" },
    { source: "adder", sourcePort: "sum", target: "multiplier", targetPort: "x" },
    {
      source: "multiplier",
      sourcePort: "product",
      target: "workflow",
      targetPort: "result",
    },
  ],
})
@driver((context) =>
  context.env["GRAPH_DRIVER_E2E_CHOICE"] === "beta" ? "beta" : "alpha"
)
@config({ profile: "native-throughput" })
@model()
class E2EDriverSelectionWorkflow extends Model {
  @port(PortDirection.INPUT) a!: number;
  @port(PortDirection.INPUT) b!: number;
  @port(PortDirection.OUTPUT) result!: number;
}

describe("engine admission routing (SAA-4582)", () => {
  afterEach(() => {
    GraphExecutionBackendRegistry.clear();
    GraphExecutionResolverRegistry.clear();
  });

  it("routes a workflow selecting a non-default driver to that backend only", async () => {
    const { engine, alpha, beta, events } = await bootRoutedEngine();
    const document = withExecution(linearDocument(), { driver: "beta" });

    const result = await engine.execute(document, { a: 2, b: 3 });

    expect(result.status).toBe(GraphExecutionStatus.SUCCEEDED);
    expect(beta.calls).toHaveLength(1);
    expect(alpha.calls).toHaveLength(0);
    expect(beta.calls[0].document.id).toBe("linear-wf");
    expect(executionMetadata(result)).toMatchObject({
      requestedEngineId: "beta",
      effectiveEngineId: "beta",
      source: "decorator",
      fallbackUsed: false,
    });

    const selected = events.filter(
      (event) => event.type === GraphExecutionEventType.DRIVER_SELECTED
    );
    expect(selected).toHaveLength(1);
    expect(selected[0].payload).toMatchObject({
      requestedEngineId: "beta",
      effectiveEngineId: "beta",
      source: "decorator",
      profile: "native-balanced",
    });
  });

  it("keeps the deployment default backend for a workflow with no selection", async () => {
    const { engine, alpha, beta, events } = await bootRoutedEngine();

    const result = await engine.execute(linearDocument(), { a: 2, b: 3 });

    expect(result.status).toBe(GraphExecutionStatus.SUCCEEDED);
    expect(alpha.calls).toHaveLength(1);
    expect(beta.calls).toHaveLength(0);
    expect(executionMetadata(result)).toMatchObject({
      requestedEngineId: "alpha",
      effectiveEngineId: "alpha",
      source: "deployment",
      fallbackUsed: false,
    });
    expect(
      events.filter(
        (event) => event.type === GraphExecutionEventType.DRIVER_SELECTED
      )
    ).toHaveLength(0);
  });

  it("honours a per-run driver override above the document selection", async () => {
    const { engine, alpha, beta } = await bootRoutedEngine();
    const document = withExecution(linearDocument(), { driver: "beta" });

    const result = await engine.execute(
      document,
      { a: 1, b: 1 },
      { driver: "alpha" }
    );

    expect(alpha.calls).toHaveLength(1);
    expect(beta.calls).toHaveLength(0);
    expect(executionMetadata(result)).toMatchObject({
      requestedEngineId: "alpha",
      source: "override",
    });
  });

  it("emits one CONFIG_IGNORED event per unknown C2 native key", async () => {
    const { engine, alpha, events } = await bootRoutedEngine();
    const document = withExecution(linearDocument(), {
      native: { futureToggle: { on: true } },
    });

    await engine.execute(document, { a: 1, b: 1 });

    expect(alpha.calls).toHaveLength(1);
    const ignored = events.filter(
      (event) => event.type === GraphExecutionEventType.CONFIG_IGNORED
    );
    expect(ignored).toHaveLength(1);
    expect(ignored[0].payload).toMatchObject({
      key: "futureToggle",
      reason: "unsupported-config-key",
    });
  });

  it("falls back to the deployment default only when configured, and reports it", async () => {
    const { engine, alpha, beta, events } = await bootRoutedEngine();
    const document = withExecution(linearDocument(), {
      driver: "gamma",
      fallback: "default",
    });

    const result = await engine.execute(document, { a: 1, b: 1 });

    expect(alpha.calls).toHaveLength(1);
    expect(beta.calls).toHaveLength(0);
    expect(executionMetadata(result)).toMatchObject({
      requestedEngineId: "gamma",
      effectiveEngineId: "alpha",
      fallbackUsed: true,
    });
    expect(
      events.filter(
        (event) =>
          event.type === GraphExecutionEventType.DRIVER_FALLBACK_USED
      )
    ).toHaveLength(1);
  });

  it("fails closed on an unknown driver without an explicit fallback", async () => {
    const { engine, alpha, beta } = await bootRoutedEngine();
    const document = withExecution(linearDocument(), { driver: "bogus" });

    await expect(engine.execute(document, { a: 1, b: 1 })).rejects.toMatchObject(
      { graphCode: "GRAPH_DRIVER_UNKNOWN" }
    );
    expect(alpha.calls).toHaveLength(0);
    expect(beta.calls).toHaveLength(0);
  });

  it("invokes onExecutionAdmitted with resolved selectors and exposes driver identity helpers", async () => {
    const { engine, alpha, beta } = await bootRoutedEngine();
    expect(engine.defaultEngineId).toBe("alpha");
    expect(engine.backendForDriver("alpha")).toBe(alpha);
    expect(engine.backendForDriver("beta")).toBe(beta);
    expect(engine.driverIdOf(alpha)).toBe("alpha");
    expect(engine.driverIdOf(beta)).toBe("beta");
    const stray = stubBackend();
    expect(engine.backendForDriver("stray")).toBeUndefined();
    expect(engine.driverIdOf(stray)).toBeUndefined();

    const document = withExecution(linearDocument(), {
      driver: "beta",
      observability: "sampled",
      observabilitySampleRate: 0.25,
      replay: false,
      cacheLedger: false,
      pinning: false,
    });
    const admissions: Array<Record<string, unknown>> = [];
    const result = await engine.execute(
      document,
      { a: 2, b: 3 },
      {
        runId: "admission-run-id",
        onExecutionAdmitted: (record) => {
          admissions.push(record as unknown as Record<string, unknown>);
        },
      }
    );

    expect(admissions).toHaveLength(1);
    expect(admissions[0]).toMatchObject({
      runId: "admission-run-id",
      workflowId: "linear-wf",
      requestedEngineId: "beta",
      effectiveEngineId: "beta",
      source: "decorator",
      fallbackUsed: false,
      profile: "native-balanced",
      observability: { level: "sampled", sampleRate: 0.25 },
      replay: false,
      cacheLedger: false,
      pinning: false,
      concurrency: expect.any(Number),
    });
    expect(executionMetadata(result)).toMatchObject({
      requestedEngineId: "beta",
      effectiveEngineId: "beta",
      observability: { level: "sampled", sampleRate: 0.25 },
      replay: false,
      cacheLedger: false,
      pinning: false,
    });
    expect(beta.calls).toHaveLength(1);
    expect(beta.calls[0].options.observability).toEqual({
      level: "sampled",
      sampleRate: 0.25,
    });
    expect(beta.calls[0].options.replay).toBe(false);
    expect(beta.calls[0].options.cacheLedger).toBe(false);
    expect(beta.calls[0].options.pinning).toBe(false);
  });

  it("joins compile -> $resolver registry ref -> engine admission resolution end to end", async () => {
    const document = graphDecoratedWorkflowCompiler(
      E2EDriverSelectionWorkflow
    );
    const record = document.settings?.["execution"] as Record<string, unknown>;

    expect(record[GRAPH_EXECUTION_RESOLVER_KEY]).toBe(
      "e2e-driver-admission-wf:execution"
    );
    expect(record.snapshot).toEqual({ profile: "native-throughput" });
    expect(JSON.stringify(document)).not.toContain("GRAPH_DRIVER_E2E_CHOICE");
    expect(JSON.stringify(document)).not.toContain("=>");

    const { engine, alpha, beta } = await bootRoutedEngine();
    const previous = process.env["GRAPH_DRIVER_E2E_CHOICE"];
    try {
      process.env["GRAPH_DRIVER_E2E_CHOICE"] = "beta";
      const betaResult = await engine.execute(document, { a: 2, b: 3 });

      expect(betaResult.status).toBe(GraphExecutionStatus.SUCCEEDED);
      expect(beta.calls).toHaveLength(1);
      expect(alpha.calls).toHaveLength(0);
      expect(executionMetadata(betaResult)).toMatchObject({
        requestedEngineId: "beta",
        effectiveEngineId: "beta",
        source: "decorator",
        profile: "native-throughput",
        fallbackUsed: false,
      });

      // Changing the environment between runs proves the resolver is evaluated
      // at admission rather than captured at compile time.
      process.env["GRAPH_DRIVER_E2E_CHOICE"] = "not-beta";
      const alphaResult = await engine.execute(document, { a: 2, b: 3 });

      expect(alphaResult.status).toBe(GraphExecutionStatus.SUCCEEDED);
      expect(alpha.calls).toHaveLength(1);
      expect(beta.calls).toHaveLength(1);
      expect(executionMetadata(alphaResult)).toMatchObject({
        requestedEngineId: "alpha",
        effectiveEngineId: "alpha",
        source: "decorator",
        profile: "native-throughput",
        fallbackUsed: false,
      });
    } finally {
      if (previous === undefined) {
        delete process.env["GRAPH_DRIVER_E2E_CHOICE"];
      } else {
        process.env["GRAPH_DRIVER_E2E_CHOICE"] = previous;
      }
    }
  });
});
